import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "../functions/api/portfolio/cost-basis-review.js";

function dbFor(observation = { observation_id: "o1", snapshot_id: "s1", position_id: "p1", isin: "INE263A01024", quantity: 10 }) {
  const writes = [];
  return {
    writes,
    prepare(sql) {
      return {
        sql, values: [],
        bind(...values) { this.values = values; return this; },
        async first() { return observation; },
        async run() { writes.push({ sql: this.sql, values: this.values }); return { success: true }; }
      };
    }
  };
}
function request(payload, origin = "https://preview.example") {
  return new Request("https://preview.example/api/portfolio/cost-basis-review", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(payload)
  });
}
const valid = {
  observationId: "o1", status: "accepted_as_reported", evidenceType: "owner_attestation",
  evidenceReference: "Owner reviewed against personal transaction records",
  observedIsin: "INE263A01024", observedQuantity: 10
};
const context = (db, overrides = {}) => ({
  request: request(valid), env: { ENABLE_INVESTMENT_LEDGER: "true", TRADING_DB: db },
  data: { identity: { email: "owner@example.test" } }, ...overrides
});

test("cost-basis review requires Access identity and Preview environment", async () => {
  const db = dbFor();
  assert.equal((await onRequestPost(context(db, { data: {} }))).status, 401);
  assert.equal((await onRequestPost(context(db, { env: { APP_ENV: "production", TRADING_DB: db } }))).status, 403);
  assert.equal(db.writes.length, 0);
});

test("cost-basis review enforces same-origin and JSON payload", async () => {
  const db = dbFor();
  assert.equal((await onRequestPost(context(db, { request: request(valid, "https://attacker.example") }))).status, 403);
  const bad = new Request("https://preview.example/api/portfolio/cost-basis-review", {
    method: "POST", headers: { Origin: "https://preview.example", "Content-Type": "text/plain" }, body: "x"
  });
  assert.equal((await onRequestPost(context(db, { request: bad }))).status, 415);
  assert.equal(db.writes.length, 0);
});

test("cost-basis review rejects malformed payload and missing observation", async () => {
  const db = dbFor();
  assert.equal((await onRequestPost(context(db, { request: request({ ...valid, status: "verified" }) }))).status, 400);
  assert.equal((await onRequestPost(context(dbFor(null)))).status, 404);
});

test("cost-basis review requires exact ISIN and quantity before append", async () => {
  const db = dbFor();
  const response = await onRequestPost(context(db, { request: request({ ...valid, observedQuantity: 9 }) }));
  assert.equal(response.status, 409);
  assert.equal(db.writes.length, 0);
});

test("valid review is append-only, attributed to Access identity and does not promote confidence", async () => {
  const db = dbFor();
  const response = await onRequestPost(context(db));
  const body = await response.json();
  assert.equal(response.status, 201);
  assert.equal(body.confidenceChanged, false);
  assert.equal(db.writes.length, 1);
  assert.match(db.writes[0].sql, /INSERT INTO portfolio_cost_basis_reviews/);
  assert.equal(db.writes[0].values[5], "owner@example.test");
  assert.equal(db.writes[0].values[4], "accepted_as_reported");
});
