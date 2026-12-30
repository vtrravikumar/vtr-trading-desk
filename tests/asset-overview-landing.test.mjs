import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("VTR Asset Desk overview is the root landing page and links to existing modules", async () => {
  const html = await readFile(new URL("../dashboard/index.html", import.meta.url), "utf8");
  assert.match(html, /<title>VTR Asset Desk<\/title>/);
  assert.match(html, /Consolidated asset valuation/);
  assert.match(html, /\/api\/assets\/overview/);
  assert.match(html, /\/trading\.html/);
  assert.match(html, /\/jewellery\.html/);
  assert.match(html, /\/real-estate\.html/);
  assert.match(html, /Valuation pending/);
  assert.match(html, /blank means unknown or not yet configured/);
});
