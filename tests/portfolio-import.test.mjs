import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "../functions/api/portfolio/import.js";

const digest = "a".repeat(64);
const positions = Array.from({ length: 19 }, (_, index) => {
  const value = index === 18 ? 13501.38 : 13501.37;
  return {
    isin: String(index).padStart(12, "0"),
    quantity_current: "2",
    quantity_free: "2",
    quantity_frozen: "0",
    closing_price_inr: String(value / 2),
    market_value_inr: value.toFixed(2)
  };
});
const total = positions.reduce((sum, row) => sum + Number(row.market_value_inr), 0);

function payload() {
  return {
    source: "hdfc_sky",
    source_sha256: digest,
    source_filename: "Holding Statement latest.pdf",
    valuation_date: "2026-12-18",
    reconciliation_status: "matched_to_statement",
    summary: {
      reported_total_value_inr: total.toFixed(2),
      calculated_total_value_inr: total.toFixed(2),
      difference_inr: "0"
    },
    positions: positions.map((row) => ({ ...row })),
    exceptions: []
  };
}

function fakeDb() {
  const batches = [];
  return {
    batches,
    prepare(sql) {
      return { sql, values: [], bind(...values) { this.values = values; return this; } };
    },
    async batch(statements) { batches.push(statements); return statements.map(() => ({ success: true })); }
  };
}

function request(body, headers = {}) {
  return new Request("https://preview.example/api/portfolio/import", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://preview.example", ...headers },
    body: JSON.stringify(body)
  });
}

test("portfolio import requires authenticated owner identity", async () => {
  const response = await onRequestPost({ request: request(payload()), env: { TRADING_DB: fakeDb() } });
  assert.equal(response.status, 401);
});

test("portfolio import rejects cross-origin requests", async () => {
  const db = fakeDb();
  const response = await onRequestPost({
    request: request(payload(), { Origin: "https://attacker.example" }),
    env: { TRADING_DB: db },
    data: { identity: { email: "owner@example.test" } }
  });
  assert.equal(response.status, 403);
  assert.equal(db.batches.length, 0);
});

test("portfolio import rejects wrong holding count and reconciliation mismatch", async () => {
  const db = fakeDb();
  const wrongCount = payload();
  wrongCount.positions.pop();
  const response = await onRequestPost({
    request: request(wrongCount), env: { TRADING_DB: db },
    data: { identity: { email: "owner@example.test" } }
  });
  assert.equal(response.status, 422);
  assert.equal((await response.json()).error, "position_total_mismatch");
  assert.equal(db.batches.length, 0);
});

test("portfolio import atomically persists a matched statement and 19 positions", async () => {
  const db = fakeDb();
  const response = await onRequestPost({
    request: request(payload()), env: { TRADING_DB: db },
    data: { identity: { email: "owner@example.test" } }
  });
  const body = await response.json();
  assert.equal(response.status, 201);
  assert.equal(body.status, "imported");
  assert.equal(body.holdingCount, 19);
  assert.equal(body.reconciliation, "matched");
  assert.equal(db.batches.length, 1);
  assert.equal(db.batches[0].length, 21);
});

test("portfolio import rejects quantity/value inconsistencies", async () => {
  const db = fakeDb();
  const bad = payload();
  bad.positions[0].quantity_free = "1";
  bad.positions[0].market_value_inr = "13501.37";
  const response = await onRequestPost({
    request: request(bad), env: { TRADING_DB: db },
    data: { identity: { email: "owner@example.test" } }
  });
  assert.equal(response.status, 422);
  assert.equal((await response.json()).error, "invalid_holding_values");
  assert.equal(db.batches.length, 0);
});

test("portfolio import accepts a later reconciled statement date and value", async () => {
  const db = fakeDb();
  const nextStatement = payload();
  nextStatement.valuation_date = "2026-12-19";
  const response = await onRequestPost({
    request: request(nextStatement), env: { TRADING_DB: db },
    data: { identity: { email: "owner@example.test" } }
  });
  const body = await response.json();
  assert.equal(response.status, 201);
  assert.equal(body.statementDate, "2026-12-19");
  assert.equal(Number(body.statementValue.toFixed(2)), Number(total.toFixed(2)));
});

test("portfolio import rejects impossible calendar dates", async () => {
  const db = fakeDb();
  const invalid = payload();
  invalid.valuation_date = "2026-02-31";
  const response = await onRequestPost({
    request: request(invalid), env: { TRADING_DB: db },
    data: { identity: { email: "owner@example.test" } }
  });
  assert.equal(response.status, 422);
  assert.equal((await response.json()).error, "invalid_statement_date");
  assert.equal(db.batches.length, 0);
});
