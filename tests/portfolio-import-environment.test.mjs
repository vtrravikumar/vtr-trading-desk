import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost as importStatement } from "../functions/api/portfolio/import.js";
import { onRequestPost as importCsv } from "../functions/api/portfolio/csv-import.js";

const request = () => new Request("https://preview.example/api/portfolio/import", { method: "POST" });
const identity = { identity: { email: "owner@example.test" } };

for (const [label, env] of [
  ["production", { APP_ENV: "production" }],
  ["missing", {}],
  ["unknown", { APP_ENV: "staging" }]
]) {
  test(`PDF import is denied when APP_ENV is ${label}`, async () => {
    const response = await importStatement({ request: request(), env, ...identity });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, "preview_only");
  });

  test(`CSV import is denied when APP_ENV is ${label}`, async () => {
    const response = await importCsv({ request: request(), env, ...identity });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, "preview_only");
  });
}

test("PDF import continues through Preview environment checks", async () => {
  const response = await importStatement({ request: request(), env: { APP_ENV: "preview" } });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "database_unavailable");
});

test("CSV import continues through Preview environment checks", async () => {
  const response = await importCsv({ request: request(), env: { APP_ENV: "preview" } });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "authentication_required");
});
