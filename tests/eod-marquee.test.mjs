import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "../functions/api/portfolio/eod-marquee.js";

function makeDb({ marketDate = "2026-12-22", marketRows = [], valuation = null } = {}) {
  return { prepare(sql) { return {
    sql, bind(value) { this.value = value; return this; },
    async first() {
      if (sql.includes("MAX(price_date)")) return { price_date: marketDate };
      if (sql.includes("FROM portfolio_valuations")) return valuation;
      return null;
    },
    async all() { return { results: marketRows }; }
  }; } };
}

test("NSE EOD marquee requires authenticated owner identity", async () => {
  const response = await onRequestGet({ env: { TRADING_DB: makeDb({}) } });
  assert.equal(response.status, 401);
});

test("NSE EOD marquee reports an honest empty state before market data is imported", async () => {
  const response = await onRequestGet({
    env: { TRADING_DB: makeDb({ marketDate: null }) }, data: { identity: { email: "owner@example.test" } }
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "empty");
  assert.deepEqual(body.marketRows, []);
});

test("NSE EOD marquee returns the whole EQ market and highlights owned holdings", async () => {
  const valuation = {
    valuation_id: "v1", valuation_date: "2026-12-22", calculated_at: "2026-12-22T12:00:00Z",
    completeness_status: "complete", valued_position_count: 1, unresolved_position_count: 0,
    price_source: "nse_udiff_final_bhavcopy"
  };
  const marketRows = [
    { symbol: "BEL", isin: "INE263A01024", close_price: 600, previous_close: 590, traded_volume: 1000, price_date: "2026-12-22", is_portfolio: 1 },
    { symbol: "INFY", isin: "INE009A01021", close_price: 1500, previous_close: 1490, traded_volume: 2000, price_date: "2026-12-22", is_portfolio: 0 }
  ];
  const response = await onRequestGet({
    env: { TRADING_DB: makeDb({ marketRows, valuation }) }, data: { identity: { email: "owner@example.test" } }
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.market.series, "EQ");
  assert.equal(body.market.count, 2);
  assert.equal(body.market.portfolioCount, 1);
  assert.equal(body.marketRows[0].change, 10);
  assert.equal(body.marketRows[0].isPortfolio, true);
  assert.equal(body.marketRows[1].isPortfolio, false);
  assert.equal(body.valuation.date, "2026-12-22");
});
