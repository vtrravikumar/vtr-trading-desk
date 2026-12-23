import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "../functions/api/portfolio/eod-marquee.js";

function makeDb(valuation, rows = []) {
  return { prepare(sql) { return {
    sql, bind(value) { this.value = value; return this; },
    async first() { return valuation; },
    async all() { return { results: rows }; }
  }; } };
}

test("EOD marquee requires authenticated owner identity", async () => {
  const response = await onRequestGet({ env: { TRADING_DB: makeDb(null) } });
  assert.equal(response.status, 401);
});

test("EOD marquee reports an honest empty state before a valuation exists", async () => {
  const response = await onRequestGet({
    env: { TRADING_DB: makeDb(null) }, data: { identity: { email: "owner@example.test" } }
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "empty");
  assert.deepEqual(body.positions, []);
});

test("EOD marquee exposes only valued lines with EOD change data and provenance", async () => {
  const valuation = {
    valuation_id: "v1", valuation_date: "2026-12-22", calculated_at: "2026-12-22T12:00:00Z",
    completeness_status: "complete", valued_position_count: 1, unresolved_position_count: 0,
    price_source: "nse_udiff_final_bhavcopy"
  };
  const rows = [{
    symbol: "BEL", instrument_name: "BHARAT ELECTRONICS", isin: "INE263A01024",
    quantity: 2, close_price: 600, price_date: "2026-12-22", previous_close: 590, status: "valued"
  }];
  const response = await onRequestGet({
    env: { TRADING_DB: makeDb(valuation, rows) }, data: { identity: { email: "owner@example.test" } }
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.complete, true);
  assert.equal(body.valuation.date, "2026-12-22");
  assert.equal(body.valuation.source, "nse_udiff_final_bhavcopy");
  assert.equal(body.positions[0].change, 10);
  assert.equal(body.positions[0].changePercent, 10 / 590 * 100);
});
