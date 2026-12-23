import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "../functions/api/portfolio/import.js";
import { parseHdfcText, StatementParseError } from "../functions/api/portfolio/hdfc-parser.js";
const statementText = [
  "Holding Statement As on 18-Dec-2026",
  "1 AEQUS LIMITED-EQ INE947N01017 3.00 3.00 0.00 0.00 0.00 0.00 0.00 0.00 0.00 228.40 685.20",
  "2 BHARAT ELECTRONIC-EQ INE263A01024 55.00 55.00 0.00 0.00 0.00 0.00 0.00 0.00 0.00 423.00 23265.00",
  "Total Value (Rs.) of Holdings: 23950.20"
].join("\n");
function fakeDb() {
  const batches = [];
  return { batches, prepare(sql) { return { sql, values: [], bind(...values) { this.values = values; return this; } }; },
    async batch(statements) { batches.push(statements); return statements.map(() => ({ success: true })); } };
}
function upload(bytes, origin = "https://preview.example") {
  const form = new FormData();
  form.append("statement", new File([bytes], "holdings.pdf", { type: "application/pdf" }));
  return new Request("https://preview.example/api/portfolio/import", { method: "POST", headers: { Origin: origin }, body: form });
}
const fakePdf = () => new TextEncoder().encode("%PDF-1.7\nnot-a-real-pdf");
test("HDFC text parser reconciles statement and returns privacy-minimised holdings", () => {
  const result = parseHdfcText(statementText);
  assert.equal(result.valuation_date, "2026-12-18");
  assert.equal(result.positions.length, 2);
  assert.equal(result.reported_total_value_inr, 23950.2);
  assert.equal(result.positions[1].quantity_current, 55);
  assert.equal("instrument_name_raw" in result.positions[0], false);
});
test("HDFC parser rejects mismatched totals, duplicate ISINs and malformed dates", () => {
  assert.throws(() => parseHdfcText(statementText.replace("23950.20", "99999.00")), StatementParseError);
  assert.throws(() => parseHdfcText(statementText.replace("INE263A01024", "INE947N01017")), StatementParseError);
  assert.throws(() => parseHdfcText(statementText.replace("18-Dec-2026", "31-Feb-2026")), StatementParseError);
});
test("server extracts and imports a real PDF with a server-calculated digest", async () => {
  const db = fakeDb();
  const response = await onRequestPost({
    request: upload(makePdf(statementText.split("\\n"))),
    env: { TRADING_DB: db }, data: { identity: { email: "owner@example.test" } }
  });
  const body = await response.json();
  assert.equal(response.status, 201);
  assert.equal(body.status, "imported");
  assert.equal(body.holdingCount, 2);
  assert.equal(body.statementDate, "2026-12-18");
  assert.match(body.sourceSha256, /^[a-f0-9]{64}$/);
  assert.equal(db.batches.length, 1);
  assert.equal(db.batches[0].length, 4);
});
test("PDF import requires authenticated owner identity", async () => {
  const response = await onRequestPost({ request: upload(fakePdf()), env: { TRADING_DB: fakeDb() } });
  assert.equal(response.status, 401);
});
test("PDF import rejects cross-origin requests without database writes", async () => {
  const db = fakeDb();
  const response = await onRequestPost({ request: upload(fakePdf(), "https://attacker.example"),
    env: { TRADING_DB: db }, data: { identity: { email: "owner@example.test" } } });
  assert.equal(response.status, 403); assert.equal(db.batches.length, 0);
});
test("PDF import rejects non-PDF uploads and never persists them", async () => {
  const db = fakeDb(), form = new FormData();
  form.append("statement", new File(["not a pdf"], "holdings.pdf", { type: "application/pdf" }));
  const request = new Request("https://preview.example/api/portfolio/import", {
    method: "POST", headers: { Origin: "https://preview.example" }, body: form });
  const response = await onRequestPost({ request, env: { TRADING_DB: db }, data: { identity: { email: "owner@example.test" } } });
  assert.equal(response.status, 422); assert.equal((await response.json()).error, "invalid_pdf");
  assert.equal(db.batches.length, 0);
});
test("PDF import rejects legacy browser-supplied JSON", async () => {
  const db = fakeDb();
  const request = new Request("https://preview.example/api/portfolio/import", {
    method: "POST", headers: { Origin: "https://preview.example", "Content-Type": "application/json" }, body: "{}" });
  const response = await onRequestPost({ request, env: { TRADING_DB: db }, data: { identity: { email: "owner@example.test" } } });
  assert.equal(response.status, 415); assert.equal(db.batches.length, 0);
});
