import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

test("dashboard inline JavaScript parses without syntax errors", async () => {
  const html = await readFile(new URL("../dashboard/trading.html", import.meta.url), "utf8");
  const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length > 0, "dashboard should contain an inline script");
  for (const [index, match] of scripts.entries()) {
    assert.doesNotThrow(
      () => new vm.Script(match[1], { filename: "dashboard/index.html" }),
      "inline script " + (index + 1) + " should parse"
    );
  }
});


test("System Health describes the implemented Upstox Preview path accurately", async () => {
  const html = await readFile(new URL("../dashboard/trading.html", import.meta.url), "utf8");
  assert.match(html, /NSE EOD \+ Upstox LTP adapter · Preview live path verified; on-demand only/);
  assert.match(html, /NSE EOD \+ Upstox intraday \(Preview\)/);
  assert.match(html, /Upstox private-use reviewed · NSE automation pending/);
  assert.match(html, /Automated daily refresh/);
  assert.doesNotMatch(html, /Not connected · no auto refresh/);
  assert.match(html, /LTP received · '\+new Date\(upstoxLastReceivedAt\)/);
});
