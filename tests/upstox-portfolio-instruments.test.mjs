import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "../functions/api/market-data/portfolio-instruments.js";

const makeRequest = (origin = "https://trading.vtrrk.in", site = "same-origin") =>
  new Request("https://trading.vtrrk.in/api/market-data/portfolio-instruments", {
    headers: { ...(origin ? { Origin: origin } : {}), "Sec-Fetch-Site": site }
  });
const identity = { identity: { email: "owner@example.test" } };

test("portfolio instrument endpoint requires owner authentication and same-origin context", async () => {
  const env = { APP_ENV: "production", TRADING_DB: {} };
  assert.equal((await onRequestGet({ request: makeRequest(), env, data: {} })).status, 401);
  assert.equal((await onRequestGet({ request: makeRequest("https://attacker.example"), env, data: identity })).status, 403);
  assert.equal((await onRequestGet({ request: makeRequest(undefined, "cross-site"), env, data: identity })).status, 403);
});

test("portfolio instrument endpoint returns active NSE holdings as Upstox ISIN keys", async () => {
  const rows = [
    { isin: "INE00Q601028", symbol: "STUDDS", instrumentName: "STUDDS ACCESS", assetClass: "equity" },
    { isin: "INF204KB14I2", symbol: "NIFTYBEES", instrumentName: "NIFTY ETF", assetClass: "etf" },
    { isin: "INVALID", symbol: "BAD", instrumentName: "Bad row", assetClass: "equity" }
  ];
  const env = {
    APP_ENV: "production",
    TRADING_DB: { prepare: () => ({ all: async () => ({ results: rows }) }) }
  };
  const response = await onRequestGet({ request: makeRequest(), env, data: identity });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.count, 2);
  assert.deepEqual(body.instruments.map(row => row.instrumentKey), [
    "NSE_EQ|INE00Q601028", "NSE_EQ|INF204KB14I2"
  ]);
});
