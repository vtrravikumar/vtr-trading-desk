import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("dashboard build identity uses generated Pages metadata and semantic version", async () => {
  const html = await readFile(new URL("../dashboard/index.html", import.meta.url), "utf8");
  const runtimeIdentity = html.match(/Promise\\.all\\(\\[fetch\\('\\/VERSION'[\\s\\S]*?\\}\\);/);
  assert.ok(runtimeIdentity, "runtime identity loader should exist");
  assert.match(runtimeIdentity[0], /fetch\\('\\/build-meta\\.json'/);
  assert.match(runtimeIdentity[0], /document\\.title=envLabel/);
  assert.match(runtimeIdentity[0], /favicon-production\\.svg/);
  assert.match(runtimeIdentity[0], /v'\\+version\\+' · '/);
  assert.doesNotMatch(runtimeIdentity[0], /v1\\.0\\.0/);
});

test("Pages build generates an exact commit identity and fails closed when unavailable", async () => {
  const script = await readFile(new URL("../scripts/generate-build-info.mjs", import.meta.url), "utf8");
  assert.match(script, /CF_PAGES_COMMIT_SHA/);
  assert.match(script, /dashboard\\/build-meta\\.json/);
  assert.match(script, /must be available during the Pages build/);
});
