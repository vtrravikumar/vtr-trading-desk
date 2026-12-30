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

test("Jewellery shared evidence manager is visible and distinguishes linked items by weight and purity", async () => {
  const html = await readFile(new URL("../dashboard/jewellery.html", import.meta.url), "utf8");
  const section = html.match(/<section class="section card" aria-label="Shared evidence documents"([^>]*)>/)?.[0] || "";
  assert.ok(section, "shared evidence section should exist");
  assert.doesNotMatch(section, /\shidden(?:\s|>)/, "shared evidence section must be visible");
  assert.match(html, /Link this document to items \(select multiple\)/);
  assert.match(html, /function evidenceItemLabel\(x\)/);
  assert.match(html, /recordedWeightG/);
  assert.match(html, /purity unknown/);
  assert.match(html, /Upload bill and link/);
});
