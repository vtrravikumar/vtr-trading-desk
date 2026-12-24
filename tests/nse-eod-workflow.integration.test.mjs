import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { onRequestPost as preview } from "../functions/api/market-data/nse-eod-preview.js";
import { onRequestPost as commitImport } from "../functions/api/market-data/nse-eod-import.js";

const headers = ["TradDt","BizDt","Sgmt","Src","FinInstrmId","ISIN","TckrSymb","SctySrs","ClsPric","PrvsClsgPric","TtlTradgVol"];
const csv = [
  headers.join(","),
  "2026-12-23,2026-12-23,CM,NSE,101,INE263A01024,BEL,EQ,600,590,1000",
  "2026-12-23,2026-12-23,CM,NSE,102,INE009A01021,INFY,EQ,1500,1490,2000",
  "2026-12-23,2026-12-23,CM,NSE,103,INF000000001,ETFCASE,BE,100,99,50"
].join("\n");
const filename = "BhavCopy_NSE_CM_0_0_0_20261223_F_0000.csv.zip";
const sha = createHash("sha256").update(csv).digest("hex");

function makeRequest(path, includeConfirmation = false) {
  const form = new FormData();
  form.append("csv", new File([csv], "BhavCopy.csv", { type: "text/csv" }));
  form.append("sourceFilename", filename);
  if (includeConfirmation) {
    form.append("confirm", "yes");
    form.append("expectedSha256", sha);
    form.append("snapshotId", "snapshot-1");
    form.append("priceDate", "2026-12-23");
  }
  return new Request("https://preview.example/api/" + path, {
    method: "POST", headers: { Origin: "https://preview.example" }, body: form
  });
}

function makeDatabase() {
  const batches = [];
  const db = {
    batches,
    async batch(statements) { batches.push(...statements); return []; },
    prepare(sql) {
      return {
        sql, args: [],
        bind(...args) { this.args = args; return this; },
        async first() {
          if (sql.includes("FROM portfolio_snapshots")) return { snapshot_id: "snapshot-1", valuation_date: "2026-12-18" };
          if (sql.includes("FROM portfolio_imports")) return { import_id: "hdfc-1", source: "hdfc_sky", reconciliation_status: "matched", parsed_holding_count: 1 };
          if (sql.includes("FROM portfolio_price_observations")) return null;
          return null;
        },
        async all() {
          if (sql.includes("FROM portfolio_positions")) return { results: [{ position_id: "position-1", isin: "INE263A01024", symbol: "BEL", quantity: 2 }] };
          if (sql.includes("FROM nse_market_eod_prices")) return { results: [] };
          return { results: [] };
        }
      };
    }
  };
  return db;
}

const owner = { identity: { email: "owner@example.test" } };

test("REL-043: preview then owner-confirmed import preserves exact source and separates market from portfolio", async () => {
  const db = makeDatabase();

  const previewResponse = await preview({
    request: makeRequest("market-data/nse-eod-preview"),
    env: { APP_ENV: "preview", OWNER_EMAIL: "owner@example.test", TRADING_DB: db }, data: owner
  });
  const previewBody = await previewResponse.json();

  assert.equal(previewResponse.status, 200);
  assert.equal(previewBody.status, "validated");
  assert.equal(previewBody.priceDate, "2026-12-23");
  assert.equal(previewBody.sourceSha256, sha);
  assert.equal(previewBody.matched, 1);
  assert.equal(previewBody.exceptions, 2);
  assert.equal(previewBody.rows.find(row => row.symbol === "BEL").status, "matched");
  assert.equal(db.batches.length, 0, "preview must not write to D1");

  const importResponse = await commitImport({
    request: makeRequest("market-data/nse-eod-import", true),
    env: { APP_ENV: "preview", OWNER_EMAIL: "owner@example.test", TRADING_DB: db }, data: owner
  });
  const importBody = await importResponse.json();

  assert.equal(importResponse.status, 200);
  assert.equal(importBody.status, "imported");
  assert.equal(importBody.priceDate, previewBody.priceDate);
  assert.equal(importBody.sourceSha256, previewBody.sourceSha256);
  assert.equal(importBody.pricedPositions, 1);
  assert.equal(importBody.marketEquityRows, 2);
  assert.equal(importBody.marketRowsAdded, 2);
  assert.equal(db.batches.length, 4, "one portfolio observation, one valuation header, one valuation line and one market batch");

  const marketInsert = db.batches.find(statement => statement.sql.includes("INSERT INTO nse_market_eod_prices"));
  assert.ok(marketInsert, "market-wide EQ data must be persisted separately");
  const storedRows = JSON.parse(marketInsert.args[0]);
  assert.equal(storedRows.length, 2);
  assert.deepEqual(storedRows.map(row => row.symbol).sort(), ["BEL", "INFY"]);
  assert.ok(storedRows.every(row => row.series === "EQ"));
  assert.ok(!storedRows.some(row => row.symbol === "ETFCASE"));
});

test("REL-043: preview rejects unauthenticated access and import rejects a changed source fingerprint", async () => {
  const db = makeDatabase();
  const unauthenticated = await preview({ request: makeRequest("market-data/nse-eod-preview"), env: { APP_ENV: "preview", OWNER_EMAIL: "owner@example.test", TRADING_DB: db } });
  assert.equal(unauthenticated.status, 403);

  const form = new FormData();
  form.append("csv", new File([csv + "\n"], "BhavCopy.csv", { type: "text/csv" }));
  form.append("sourceFilename", filename);
  form.append("confirm", "yes");
  form.append("expectedSha256", sha);
  form.append("snapshotId", "snapshot-1");
  form.append("priceDate", "2026-12-23");
  const changed = await commitImport({
    request: new Request("https://preview.example/api/market-data/nse-eod-import", {
      method: "POST", headers: { Origin: "https://preview.example" }, body: form
    }),
    env: { APP_ENV: "preview", OWNER_EMAIL: "owner@example.test", TRADING_DB: db }, data: owner
  });
  assert.equal(changed.status, 409);
  assert.equal((await changed.json()).error, "source_fingerprint_changed");
  assert.equal(db.batches.length, 0, "a changed file must never be committed");
});
