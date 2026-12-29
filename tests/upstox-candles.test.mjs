import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "../functions/api/market-data/candles.js";

const url = "https://tradingpreview.vtrrk.in/api/market-data/candles?instrument_key=NSE_EQ%7CINE848E01016&from_date=2025-01-01&to_date=2025-01-31";
const request = (origin = "https://tradingpreview.vtrrk.in", fetchSite = "same-origin") => new Request(url, { headers: { ...(origin ? { Origin: origin } : {}), "Sec-Fetch-Site": fetchSite } });
const identity = { identity: { email: "owner@example.test" } };
const env = { APP_ENV: "preview", UPSTOX_ANALYTICS_TOKEN: "test-token", TRADING_DB: { prepare: () => ({ bind: () => ({ run: async () => ({ success: true }), first: async () => ({ count: 1 }) }) }), batch: async statements => statements.map(() => ({ success: true })) } };

test("daily candles are Preview-only, authenticated and same-origin", async () => {
  assert.equal((await onRequestGet({ request: request(), env: { ...env, APP_ENV: "invalid" }, data: identity })).status, 403);
  assert.equal((await onRequestGet({ request: request(), env, data: {} })).status, 401);
  assert.equal((await onRequestGet({ request: request("https://attacker.example"), env, data: identity })).status, 403);
  assert.equal((await onRequestGet({ request: request(null), env, data: identity })).status, 200); // Origin may be absent on same-origin GET.
  assert.equal((await onRequestGet({ request: request("https://tradingpreview.vtrrk.in", "cross-site"), env, data: identity })).status, 403);
});

test("daily candles validate instrument and bounded date range", async () => {
  for (const query of [
    "instrument_key=BAD&from_date=2025-01-01&to_date=2025-01-31",
    "instrument_key=NSE_EQ%7CINE848E01016&from_date=2025-02-01&to_date=2025-01-01",
    "instrument_key=NSE_EQ%7CINE848E01016&from_date=2010-01-01&to_date=2025-01-01"
  ]) {
    const req = new URL("https://tradingpreview.vtrrk.in/api/market-data/candles");
    req.search = query;
    const validatedRequest = new Request(req, { headers: { Origin: req.origin, "Sec-Fetch-Site": "same-origin" } });
    const response = await onRequestGet({ request: validatedRequest, env, data: identity });
    assert.equal(response.status, 400);
  }
});

test("daily candles require a configured token and never expose it", async () => {
  const missing = await onRequestGet({ request: request(), env: { APP_ENV: "preview", TRADING_DB: env.TRADING_DB }, data: identity });
  assert.equal(missing.status, 503);

  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = { url: String(url), authorization: options.headers.Authorization };
    return Response.json({ status: "success", data: { candles: [
      ["2025-01-02T00:00:00+05:30", 100, 110, 95, 105, 1234, 0]
    ] } });
  };
  try {
    const response = await onRequestGet({ request: request(), env, data: identity });
    const raw = await response.text();
    const body = JSON.parse(raw);
    assert.equal(response.status, 200);
    assert.equal(captured.authorization, "Bearer test-token");
    assert.match(captured.url, /v3\/historical-candle\/NSE_EQ%7CINE848E01016\/days\/1\/2025-01-31\/2025-01-01/);
    assert.equal(body.candleCount, 1);
    assert.equal(body.persistedCount, 1);
    assert.match(body.sourceSha256, /^[a-f0-9]{64}$/);
    assert.equal(body.candles[0].close, 105);
    assert.equal(body.candles[0].priceType, "historical_daily_candle");
    assert.equal(raw.includes("test-token"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("daily candles reject missing volume and candles outside the requested date range", async () => {
  const originalFetch = globalThis.fetch;
  try {
    for (const candles of [
      [["2025-01-02T00:00:00+05:30", 100, 110, 95, 105, null, 0]],
      [["2025-02-02T00:00:00+05:30", 100, 110, 95, 105, 1234, 0]],
      [
        ["2025-01-02T00:00:00+05:30", 100, 110, 95, 105, 1234, 0],
        ["2025-01-02T00:00:00+05:30", 101, 111, 96, 106, 1235, 0]
      ]
    ]) {
      globalThis.fetch = async () => Response.json({ status: "success", data: { candles } });
      const response = await onRequestGet({ request: request(), env, data: identity });
      assert.equal(response.status, 502);
      assert.equal((await response.json()).error, "upstox_invalid_candle_response");
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("daily candle route rejects malformed candles and provider failures", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ status: "success", data: { candles: [
      ["2025-01-02T00:00:00+05:30", 100, 90, 95, 105, 1234, 0]
    ] } });
    let response = await onRequestGet({ request: request(), env, data: identity });
    assert.equal(response.status, 502);
    assert.equal((await response.json()).error, "upstox_invalid_candle_response");

    globalThis.fetch = async () => new Response("unauthorised", { status: 401 });
    response = await onRequestGet({ request: request(), env, data: identity });
    assert.equal(response.status, 502);
    assert.equal((await response.json()).error, "upstox_credential_rejected");
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("daily candles persist to D1 in Production as well as Preview", async () => {
  const originalFetch = globalThis.fetch;
  let batchCount = 0;
  const db = {
    prepare: () => ({ bind: () => ({ first: async () => ({ count: 1 }) }) }),
    batch: async statements => { batchCount += 1; return statements.map(() => ({ success: true })); }
  };
  globalThis.fetch = async () => Response.json({ status: "success", data: { candles: [
    ["2025-01-02T00:00:00+05:30", 100, 110, 95, 105, 1234, 0]
  ] } });
  try {
    const response = await onRequestGet({ request: request(), env: { ...env, APP_ENV: "production", TRADING_DB: db }, data: identity });
    assert.equal(response.status, 200);
    assert.equal(batchCount, 1);
    assert.equal((await response.json()).persistedCount, 1);
  } finally { globalThis.fetch = originalFetch; }
});
