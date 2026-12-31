import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const readDashboard = () => readFile(new URL("../dashboard/trading.html", import.meta.url), "utf8");

test("holdings table keeps eight headers aligned with row values and empty state", async () => {
  const html = await readDashboard();
  const header = html.match(/<table class="table"><thead><tr>([\s\S]*?)<\/tr>/);
  assert.ok(header, "holdings table header should exist");
  assert.equal([...header[1].matchAll(/<th\b/g)].length, 8);
  assert.doesNotMatch(header[1], /\bISIN\b/i);
  assert.match(html, /<tbody id="holdings-rows"><tr><td colspan="8"/);

  const cellsExpression = html.match(/const cells=\[([\s\S]*?)\];/);
  assert.ok(cellsExpression, "holdings renderer should define its data cells");
  const money = value => value == null ? "—" : "₹" + Number(value).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const percent = value => value == null ? "—" : (Number(value) >= 0 ? "+" : "") + Number(value).toFixed(2) + "%";
  const signedMoney = value => value == null ? "—" : (Number(value) >= 0 ? "+" : "−") + money(Math.abs(Number(value)));
  const cells = vm.runInNewContext("[" + cellsExpression[1] + "]", {
    item: {
      instrumentName: "Example Ltd", symbol: "EXAMPLE", isin: "INE000000000",
      quantity: 4, averageCost: 100, investedValue: 400, closePrice: 110,
      marketValue: 440, pnl: 40, pnlPercent: 10,
    },
    displayedPrice: 110, displayedValue: 440, displayedPnl: 40, displayedPnlPercent: 10,
    money, percent, signedMoney,
  });
  assert.equal(cells.length, 8);
  assert.equal(cells[0], "Example Ltd");
  assert.equal(cells[1], "4");
  assert.equal(cells[4], "₹110");
  assert.equal(cells[5], "₹440");
  assert.equal(cells[6], "+₹40");
  assert.equal(cells[7], "+10.00%");
});

test("ISIN remains available on the instrument cell to hover and assistive technology", async () => {
  const html = await readDashboard();
  assert.match(html, /td\.title=item\.isin\?'ISIN: '\+item\.isin:'ISIN unavailable'/);
  assert.match(html, /setAttribute\('aria-label',cells\[i\]\+\(item\.isin\?', ISIN '\+item\.isin:''\)\)/);
});

test("cost-basis provenance stays visible while AI confidence remains internal metadata", async () => {
  const html = await readDashboard();
  assert.match(html, /aria-label="Cost-basis provenance legend"/);
  assert.match(html, />AI-assisted retrieval · owner confirmed<\/span>/);
  assert.match(html, /confidence==='unverified'/);
  assert.match(html, /dot\.title='AI-derived';dot\.setAttribute\('aria-label','AI-derived'\)/);
  assert.doesNotMatch(html, /AI-derived · unverified/);
});
