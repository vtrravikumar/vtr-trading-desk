import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet, onRequestPost } from "../functions/api/paper/summary.js";

function request(body, contentType = "application/json") {
  return new Request("https://desk.example/api/paper/summary", {
    method: "POST",
    headers: { "Content-Type": contentType, "Origin": "https://desk.example" },
    body: JSON.stringify(body)
  });
}

function fakeDb(existing = [], complete = true) {
  const batches = [];
  return {
    batches,
    prepare(sql) {
      const statement = {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        async all() {
          if (sql.includes("SELECT family FROM paper_accounts")) return { results: existing };
          if (sql.includes("FROM paper_accounts ORDER BY family")) return { results: existing };
          if (sql.includes("COUNT(*) AS open_positions")) return { results: [] };
          return { results: [] };
        },
        async first() {
          if (sql.includes("paper_cash_ledger")) return { count: complete ? 2 : 1 };
          if (sql.includes("paper_events")) return { count: complete ? 2 : 1 };
          if (sql.includes("paper_control")) return complete ? { control_id: 1 } : null;
          return null;
        }
      };
      return statement;
    },
    async batch(statements) { batches.push(statements); return statements.map(() => ({ success: true })); }
  };
}

test("paper API fails closed when D1 is unavailable", async () => {
  const response = await onRequestGet({ env: {} });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).status, "not_configured");
});

test("paper summary never invents accounts before initialisation", async () => {
  const response = await onRequestGet({ env: { APP_ENV: "preview", TRADING_DB: fakeDb() } });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "uninitialised");
  assert.equal(body.simulationOnly, true);
  assert.equal(body.liveTradingEnabled, false);
  assert.deepEqual(body.accounts, [null, null]);
});

test("paper bootstrap rejects cross-origin and origin-less requests", async () => {
  const db = fakeDb();
  const crossOrigin = new Request("https://desk.example/api/paper/summary", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Origin": "https://attacker.example" },
    body: JSON.stringify({ action: "initialise_preview_accounts" })
  });
  const missingOrigin = new Request("https://desk.example/api/paper/summary", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "initialise_preview_accounts" })
  });
  assert.equal((await onRequestPost({ request: crossOrigin, env: { APP_ENV: "preview", TRADING_DB: db } })).status, 403);
  assert.equal((await onRequestPost({ request: missingOrigin, env: { APP_ENV: "preview", TRADING_DB: db } })).status, 403);
  assert.equal(db.batches.length, 0);
});

test("paper initialisation requires JSON and an explicit supported action", async () => {
  const db = fakeDb();
  const wrongType = await onRequestPost({ request: request({ action: "initialise_preview_accounts" }, "text/plain"), env: { APP_ENV: "preview", TRADING_DB: db } });
  assert.equal(wrongType.status, 415);
  const wrongAction = await onRequestPost({ request: request({ action: "anything_else" }), env: { APP_ENV: "preview", TRADING_DB: db } });
  assert.equal(wrongAction.status, 400);
  assert.equal(db.batches.length, 0);
});

test("paper initialisation atomically creates the two approved isolated accounts", async () => {
  const db = fakeDb();
  const response = await onRequestPost({
    request: request({ action: "initialise_preview_accounts" }),
    env: { APP_ENV: "preview", TRADING_DB: db },
    data: { identity: { email: "owner@example.test" } }
  });
  const body = await response.json();
  assert.equal(response.status, 201);
  assert.equal(body.status, "initialised");
  assert.equal(body.accounts.length, 2);
  assert.equal(body.accounts[0].initialCapital, 125000);
  assert.equal(body.accounts[1].initialCapital, 125000);
  assert.equal(db.batches.length, 1);
  assert.equal(db.batches[0].length, 7);
});

test("repeat initialisation is idempotent only when funding and audit records are complete", async () => {
  const complete = fakeDb([{ family: "swing" }, { family: "positional" }], true);
  const response = await onRequestPost({
    request: request({ action: "initialise_preview_accounts" }),
    env: { APP_ENV: "preview", TRADING_DB: complete }
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "already_initialised");
  assert.equal(complete.batches.length, 0);

  const incomplete = fakeDb([{ family: "swing" }, { family: "positional" }], false);
  const inconsistent = await onRequestPost({
    request: request({ action: "initialise_preview_accounts" }),
    env: { APP_ENV: "preview", TRADING_DB: incomplete }
  });
  assert.equal(inconsistent.status, 409);
  assert.equal(incomplete.batches.length, 0);
});

test("partial paper account state is not silently repaired or overwritten", async () => {
  const db = fakeDb([{ family: "swing" }]);
  const response = await onRequestPost({
    request: request({ action: "initialise_preview_accounts" }),
    env: { APP_ENV: "preview", TRADING_DB: db }
  });
  assert.equal(response.status, 409);
  assert.equal(db.batches.length, 0);
});

test("paper initialisation rejects production, missing and unknown APP_ENV before database access", async () => { for (const env of [{ APP_ENV: "production" }, {}, { APP_ENV: "staging" }]) { const response = await onRequestPost({ request: request({ action: "initialise_preview_accounts" }), env }); assert.equal(response.status, 403); assert.equal((await response.json()).error, "preview_only"); } });
