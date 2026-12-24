import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

test("dashboard inline JavaScript parses without syntax errors", async () => {
  const html = await readFile(new URL("../dashboard/index.html", import.meta.url), "utf8");
  const scripts = [...html.matchAll(/<script(?:\\s[^>]*)?>([\\s\\S]*?)<\\/script>/gi)];
  assert.ok(scripts.length > 0, "dashboard should contain an inline script");
  for (const [index, match] of scripts.entries()) {
    assert.doesNotThrow(
      () => new vm.Script(match[1], { filename: "dashboard/index.html" }),
      `inline script ${index + 1} should parse`
    );
  }
});
