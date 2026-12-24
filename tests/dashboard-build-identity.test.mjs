import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("dashboard build identity reads semantic version from VERSION", async () => {
  const html = await readFile(new URL("../dashboard/index.html", import.meta.url), "utf8");
  assert.match(html, /fetch\('\/VERSION'/);
  assert.match(html, /v'\+version\+' · '/);
  assert.match(html, /v0\.1\.0 · commit unavailable/);
  assert.doesNotMatch(html, /v1\.0\.0 · /);
});
