import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost as importStatement } from "../functions/api/portfolio/import.js";
import { onRequestPost as importCsv } from "../functions/api/portfolio/csv-import.js";

const owner = { identity: { email: "owner@example.test" } };

test("PDF statement import fails closed outside explicit Preview environment", async () => {
  for (const APP_ENV of ["production", undefined]) {
    const response = await importStatement({
      request: new Request("https://c9573910.vtr-trading-desk.pages.dev/api/portfolio/import", { method: "POST" }),
      env: { APP_ENV, TRADING_DB: {} },
      data: owner
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, "production_import_disabled");
  }
});

test("AI CSV import fails closed outside explicit Preview environment", async () => {
  for (const APP_ENV of ["production", undefined]) {
    const response = await importCsv({
      request: new Request("https://c9573910.vtr-trading-desk.pages.dev/api/portfolio/csv-import", { method: "POST" }),
      env: { APP_ENV, TRADING_DB: {} },
      data: owner
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, "production_import_disabled");
  }
});
