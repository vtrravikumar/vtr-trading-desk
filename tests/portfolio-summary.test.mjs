import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "../functions/api/portfolio/summary.js";

function makeDb(snapshot, rows = []) {
  return {
    prepare(sql) {
      return {
        sql,
        bind(value) { this.value = value; return this; },
        async first() { return snapshot; },
        async all() { return { results: rows }; }
      };
    }
  };
}

test("portfolio summary requires authenticated Access identity", async () => {
  const response = await onRequestGet({ env: { TRADING_DB: makeDb(null) } });
  assert.equal(response.status, 401);
});

test("portfolio summary reports empty state without inventing holdings", async () => {
  const response = await onRequestGet({
    env: { TRADING_DB: makeDb(null) }, data: { identity: { email: "owner@example.test" } }
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "empty");
  assert.deepEqual(body.positions, []);
});

test("portfolio summary returns stored holdings and completeness metadata", async () => {
  const snapshot = {
    snapshot_id: "s1", valuation_date: "2026-12-18", captured_at: "2026-12-18T10:00:00Z",
    total_equity_value: 1000, completeness_status: "complete", exception_count: 0, source: "hdfc_sky"
  };
  const rows = [{
    position_id: "p1", isin: "INE263A01024", symbol: "BEL", instrument_name: "BHARAT ELECTRONICS", quantity: 2,
    average_cost: null, closing_price: 500, market_value: 1000,
    valuation_status: "valued", asset_class: "unclassified", sector: null,
    owner_classification: "unclassified"
  }];
  const response = await onRequestGet({
    env: { TRADING_DB: makeDb(snapshot, rows) }, data: { identity: { email: "owner@example.test" } }
  });
  const body = await response.json();
  assert.equal(body.complete, true);
  assert.equal(body.positionCount, 1);
  assert.equal(body.positions[0].isin, "INE263A01024");
  assert.equal(body.positions[0].instrumentName, "BHARAT ELECTRONICS");
  assert.equal(body.positions[0].marketValue, 1000);
});
