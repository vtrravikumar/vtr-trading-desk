import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("dashboard build identity uses generated Pages metadata and semantic version", async () => {
  const html = await readFile(new URL("../dashboard/index.html", import.meta.url), "utf8");
  const start = html.indexOf("Promise.all([fetch('/VERSION'");
  assert.notEqual(start, -1, "runtime identity loader should exist");
  const end = html.indexOf("</script>", start);
  const runtimeIdentity = html.slice(start, end);
  assert.ok(runtimeIdentity.includes("fetch('/build-meta.json'"));
  assert.ok(runtimeIdentity.includes("document.title=envLabel"));
  assert.ok(runtimeIdentity.includes("favicon-production.svg"));
  assert.ok(runtimeIdentity.includes("v'+version+' · '"));
  assert.ok(!runtimeIdentity.includes("v1.0.0"));
});

test("Pages build generates an exact commit identity and fails closed when unavailable", async () => {
  const script = await readFile(new URL("../scripts/generate-build-info.mjs", import.meta.url), "utf8");
  assert.ok(script.includes("CF_PAGES_COMMIT_SHA"));
  assert.ok(script.includes("dashboard/build-meta.json"));
  assert.ok(script.includes("must be available during the Pages build"));
});
