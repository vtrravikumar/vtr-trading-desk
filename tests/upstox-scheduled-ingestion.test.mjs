import test from "node:test";
import assert from "node:assert/strict";
import worker from "../workers/upstox-eod-cron/src/index.js";
import { onRequestGet } from "../functions/api/market-data/ingestion-runs.js";

test("scheduled worker fetches and persists validated daily candles and records run summary", async () => {
  const statements = [];
  const batches = [];
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            all: async () => ({ results: [{ isin: "INE00Q601028", symbol: "STUDDS" }] }),
            all: async () => ({ results: [{ isin: "INE00Q601028", symbol: "STUDDS" }] }),
            run: async () => { statements.push({ sql, args }); return { success: true }; }
          };
        }
      };
    },
    batch: async batch => { batches.push(batch); return batch.map(() => ({ meta: { changes: 1 } })); }
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ status: "success", data: { candles: [
    ["2026-12-28T00:00:00+05:30", 451, 453.7, 449.95, 450.75, 13083, 0]
  ] } });
  const pending = [];
  try {
    await worker.scheduled({ scheduledTime: Date.parse("2026-12-29T14:00:00Z") },
      { TRADING_DB: db, UPSTOX_ANALYTICS_TOKEN: "test-token" },
      { waitUntil: promise => pending.push(promise) });
    await Promise.all(pending);
    assert.equal(batches.length, 1);
    assert.equal(batches[0].length, 1);
    assert.equal(statements.length, 2); // start and completion ledger writes
    assert.match(statements[1].sql, /run_status=\?/);
    assert.equal(statements[1].args[1], "succeeded");
    assert.equal(statements[1].args[2], 1);
    assert.equal(statements[1].args[3], 1);
    assert.equal(statements[1].args[6], 1);
    assert.equal(statements[1].args[7], 1);
  } finally { globalThis.fetch = originalFetch; }
});

test("ingestion history API is authenticated and same-origin", async () => {
  const request = new Request("https://trading.vtrrk.in/api/market-data/ingestion-runs", {
    headers: { Origin: "https://trading.vtrrk.in", "Sec-Fetch-Site": "same-origin" }
  });
  assert.equal((await onRequestGet({ request, env: { TRADING_DB: {} }, data: {} })).status, 401);
  const response = await onRequestGet({
    request, data: { identity: { email: "owner@example.test" } },
    env: { TRADING_DB: { prepare: () => ({ all: async () => ({ results: [{ run_id: "r1", run_status: "succeeded" }] }) }) } }
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).runs.length, 1);
});
