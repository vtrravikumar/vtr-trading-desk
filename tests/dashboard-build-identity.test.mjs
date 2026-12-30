import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("dashboard build identity loads published version and Pages metadata", async () => {
  const html = await readFile(new URL("../dashboard/trading.html", import.meta.url), "utf8");
  const start = html.indexOf("Promise.all([fetch('/VERSION'");
  assert.notEqual(start, -1, "runtime identity loader should exist");
  const end = html.indexOf("</script>", start);
  const runtimeIdentity = html.slice(start, end);
  assert.ok(runtimeIdentity.includes("fetch('/build-meta.json'"));
  assert.ok(runtimeIdentity.includes("document.title=envLabel"));
  assert.ok(runtimeIdentity.includes("favicon-production.svg"));
  assert.ok(runtimeIdentity.includes("v'+version+' · '"));
});

test("Pages build publishes semantic version alongside generated commit metadata", async () => {
  const script = await readFile(new URL("../scripts/generate-build-info.mjs", import.meta.url), "utf8");
  assert.ok(script.includes('readFile(resolve(root, "VERSION")'));
  assert.ok(script.includes('resolve(outputDir, "VERSION")'));
  assert.ok(script.includes('resolve(outputDir, "build-meta.json")'));
  assert.ok(script.includes("CF_PAGES_COMMIT_SHA"));
});

test("dashboard build identity validates semantic versions with the expected format", async () => {
  const html = await readFile(new URL("../dashboard/trading.html", import.meta.url), "utf8");
  const start = html.indexOf("Promise.all([fetch('/VERSION'");
  assert.notEqual(start, -1, "runtime identity loader should exist");
  const end = html.indexOf("</script>", start);
  const runtimeIdentity = html.slice(start, end);
  assert.ok(runtimeIdentity.includes("!/^\\d+\\.\\d+\\.\\d+$/.test(version)"));
  const versionPattern = /^\d+\.\d+\.\d+$/;
  for (const valid of ["0.1.0", "1.0.0", "12.34.56"]) assert.match(valid, versionPattern);
  for (const invalid of ["v1.0.0", "1.0", "1.0.0-beta", "1..0"]) assert.doesNotMatch(invalid, versionPattern);
});
