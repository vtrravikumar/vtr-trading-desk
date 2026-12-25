import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "../functions/api/market-data/quotes.js";

const makeRequest = (keys = "NSE_EQ|INE848E01016") => {
  const url = new URL("https://tradingpreview.vtrrk.in/api/market-data/quotes");
  url.searchParams.set("instrument_key", keys);
  return new Request(url, { headers: { Origin: url.origin, "Sec-Fetch-Site": "same-origin" } });
};
const identity = { identity: { email: "owner@example.test" } };

test("Upstox live quotes use the same explicit feature flag in Preview and Production", async () => {
  for (const APP_ENV of ["preview", "production"]) {
    let response = await onRequestGet({ request: makeRequest(), env: { APP_ENV, ENABLE_UPSTOX_LIVE_QUOTES: "false" }, data: identity });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, "live_quotes_disabled");
    response = await onRequestGet({ request: makeRequest(), env: { APP_ENV, ENABLE_UPSTOX_LIVE_QUOTES: "true" }, data: {} });
    assert.equal(response.status, 401);
    const request = makeRequest();
    const crossOrigin = new Request(request, { headers: { Origin: "https://attacker.example", "Sec-Fetch-Site": "same-origin" } });
    response = await onRequestGet({ request: crossOrigin, env: { APP_ENV, ENABLE_UPSTOX_LIVE_QUOTES: "true" }, data: identity });
    assert.equal(response.status, 403);
    const noOrigin = new Request(makeRequest(), { headers: { "Sec-Fetch-Site": "same-origin" } });
    response = await onRequestGet({ request: noOrigin, env: { APP_ENV, ENABLE_UPSTOX_LIVE_QUOTES: "true" }, data: identity });
    assert.equal(response.status, 503); // same-origin passed; missing token stops the request.
  }
});

test("Upstox quote route validates keys and requires the Analytics Token", async () => {
  let response = await onRequestGet({ request: makeRequest(), env: { APP_ENV: "preview", ENABLE_UPSTOX_LIVE_QUOTES: "true" }, data: identity });
  assert.equal(response.status, 503);
  response = await onRequestGet({ request: makeRequest(), env: { APP_ENV: "production", ENABLE_UPSTOX_LIVE_QUOTES: "true" }, data: identity });
  assert.equal(response.status, 503);
  response = await onRequestGet({
    request: makeRequest("NSE_EQ|bad"),
    env: { APP_ENV: "preview", ENABLE_UPSTOX_LIVE_QUOTES: "true", UPSTOX_ANALYTICS_TOKEN: "secret" },
    data: identity
  });
  assert.equal(response.status, 400);
});

test("Upstox LTP response is normalised without exposing the credential", async () => {
  const originalFetch = globalThis.fetch;
  const secret = "never-return-this-secret";
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = { url: String(url), authorization: options.headers.Authorization };
    return Response.json({
      status: "success",
      data: {
        "NSE_EQ:INE848E01016": {
          instrument_token: "NSE_EQ|INE848E01016",
          last_price: 123.45,
          cp: 120,
          volume: 9876,
          ltq: 10
        }
      }
    });
  };
  try {
    const response = await onRequestGet({
      request: makeRequest(),
      env: { APP_ENV: "preview", ENABLE_UPSTOX_LIVE_QUOTES: "true", UPSTOX_ANALYTICS_TOKEN: secret },
      data: identity
    });
    const raw = await response.text();
    const body = JSON.parse(raw);
    assert.equal(response.status, 200);
    assert.equal(captured.authorization, `Bearer ${secret}`);
    assert.match(captured.url, /v3\/market-quote\/ltp/);
    assert.equal(body.quotes[0].lastPrice, 123.45);
    assert.equal(body.quotes[0].previousClose, 120);
    assert.equal(body.quotes[0].priceType, "intraday_ltp");
    assert.equal(body.quotes[0].providerTimestamp, null);
    assert.equal(raw.includes(secret), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Upstox quote route fails closed on provider failures and incomplete quote sets", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response("unauthorised", { status: 401 });
    let response = await onRequestGet({
      request: makeRequest(),
      env: { APP_ENV: "preview", ENABLE_UPSTOX_LIVE_QUOTES: "true", UPSTOX_ANALYTICS_TOKEN: "secret" },
      data: identity
    });
    assert.equal(response.status, 502);
    assert.equal((await response.json()).error, "upstox_credential_rejected");

    globalThis.fetch = async () => Response.json({ status: "success", data: {} });
    response = await onRequestGet({
      request: makeRequest(),
      env: { APP_ENV: "preview", ENABLE_UPSTOX_LIVE_QUOTES: "true", UPSTOX_ANALYTICS_TOKEN: "secret" },
      data: identity
    });
    assert.equal(response.status, 424);
    assert.equal((await response.json()).error, "upstox_quote_set_incomplete");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
