import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("VTR Asset Desk overview is the root landing page and links to existing modules", async () => {
  const html = await readFile(new URL("../dashboard/index.html", import.meta.url), "utf8");
  assert.match(html, /<title>VTR Asset Desk<\/title>/);
  assert.match(html, /Consolidated asset valuation/);
  assert.match(html, /\/api\/assets\/overview/);
  assert.match(html, /Valuation pending/);
  assert.match(html, /blank means unknown or not yet configured/);
});

test("Jewellery and Real Estate module navigation links are unique and cross-linked", async () => {
  const jewellery = await readFile(new URL("../dashboard/jewellery.html", import.meta.url), "utf8");
  const property = await readFile(new URL("../dashboard/real-estate.html", import.meta.url), "utf8");
  for (const [name, html, activeHref] of [
    ["Jewellery", jewellery, "/jewellery.html"],
    ["Real Estate", property, "/real-estate.html"]
  ]) {
    const nav = html.match(/<nav class="tabs">([\s\S]*?)<\/nav>/)?.[1] || "";
    assert.equal((nav.match(/href="\//g) || []).length, 4, name + " navigation should have four module links");
    assert.match(nav, /href="\/">Asset Desk overview<\/a>/);
    assert.match(nav, /href="\/trading\.html">Stocks &amp; Trading<\/a>/);
    assert.match(nav, /href="\/jewellery\.html">Jewellery<\/a>/);
    assert.match(nav, /href="\/real-estate\.html">Real Estate<\/a>/);
    assert.equal((nav.match(/class="active"/g) || []).length, 1, name + " should have one active navigation item");
    assert.match(nav, new RegExp('class="active" href="' + activeHref.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + '"'));
  }
});

test("Jewellery inventory displays a red Needs review badge for unaccepted items", async () => {
  const html = await readFile(new URL("../dashboard/jewellery.html", import.meta.url), "utf8");
  assert.match(html, /review-badge/);
  assert.match(html, /Needs review/);
  assert.match(html, /reviewStatus\|\|"needs_review"/);
  assert.match(html, /!==\s*"accepted"/);
});
test("Jewellery summary cards filter the inventory and display sourced dated metal rates", async () => {
  const html = await readFile(new URL("../dashboard/jewellery.html", import.meta.url), "utf8");
  assert.match(html, /data-summary-filter="gold"/);
  assert.match(html, /data-summary-filter="silver"/);
  assert.match(html, /data-summary-filter="diamond"/);
  assert.match(html, /data-summary-filter="review"/);
  assert.match(html, /renderRateCards/);
  assert.match(html, /gold_24k/);
  assert.match(html, /gold_22k/);
  assert.match(html, /silver_999/);
  assert.match(html, /rateSourceReference|source_reference/);
  assert.match(html, /rateDate/);
});
test("Diamond market estimate uses acquisition cost as the baseline in inventory and item details", async () => {
  const inventory = await readFile(new URL("../dashboard/jewellery.html", import.meta.url), "utf8");
  const detail = await readFile(new URL("../dashboard/jewellery-item.html", import.meta.url), "utf8");
  assert.match(inventory, /diamondBaseline=x\.subtype==="diamond"&&x\.purchaseAmount!=null/);
  assert.match(inventory, /Acquisition-cost baseline/);
  assert.match(detail, /Market estimate:/);
  assert.match(detail, /item\.subtype==="diamond"&&item\.purchaseAmount!=null/);
  assert.match(detail, /acquisition-cost baseline/);
});

test("Jewellery inventory keeps documents inside item details, not in a shared bottom panel", async () => {
  const inventory = await readFile(new URL("../dashboard/jewellery.html", import.meta.url), "utf8");
  const detail = await readFile(new URL("../dashboard/jewellery-item.html", import.meta.url), "utf8");
  assert.doesNotMatch(inventory, /Shared evidence documents|evidence-upload|evidence-items/);
  assert.match(inventory, /api\/assets\/jewellery\/valuation/);
  assert.match(inventory, /Indicative/);
  assert.match(detail, /Bills &amp; Certificates/);
  assert.match(detail, /Upload and link to this item/);
  assert.match(detail, /data-unlink/);
});
