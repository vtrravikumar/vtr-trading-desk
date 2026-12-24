import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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
  return { batches, prepare(sql) { return { sql, values: [], bind(...values) { this.values = values; return this; }, async first() { return null; } }; },
    async batch(statements) { batches.push(statements); return statements.map(() => ({ success: true })); } };
}
function upload(bytes, origin = "https://preview.example") {
  const form = new FormData();
  form.append("statement", new File([bytes], "holdings.pdf", { type: "application/pdf" }));
  form.append("expectedSha256", createHash("sha256").update(bytes).digest("hex"));
  return new Request("https://preview.example/api/portfolio/import", { method: "POST", headers: { Origin: origin }, body: form });
}
const fakePdf = () => new TextEncoder().encode("%PDF-1.7\nnot-a-real-pdf");
function makePdf(lines) {
  const nl = String.fromCharCode(10), slash = String.fromCharCode(92);
  const escape = (value) => value.split(slash).join(slash + slash)
    .replaceAll("(", slash + "(").replaceAll(")", slash + ")");
  const stream = lines.map((line, index) =>
    "BT /F1 10 Tf 40 " + (760 - index * 18) + " Td (" + escape(line) + ") Tj ET"
  ).join(nl);
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + new TextEncoder().encode(stream).length + " >>" + nl + "stream" + nl + stream + nl + "endstream"
  ];
  let pdf = "%PDF-1.4" + nl;
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(new TextEncoder().encode(pdf).length);
    pdf += (index + 1) + " 0 obj" + nl + objects[index] + nl + "endobj" + nl;
  }
  const xref = new TextEncoder().encode(pdf).length;
  pdf += "xref" + nl + "0 " + (objects.length + 1) + nl + "0000000000 65535 f " + nl;
  for (const offset of offsets.slice(1)) pdf += String(offset).padStart(10, "0") + " 00000 n " + nl;
  pdf += "trailer" + nl + "<< /Size " + (objects.length + 1) + " /Root 1 0 R >>" + nl +
    "startxref" + nl + xref + nl + "%%EOF";
  return new TextEncoder().encode(pdf);
}
test("HDFC text parser reconciles statement and returns privacy-minimised holdings", () => {
  const result = parseHdfcText(statementText);
  assert.equal(result.valuation_date, "2026-12-18");
  assert.equal(result.positions.length, 2);
  assert.equal(result.reported_total_value_inr, 23950.2);
  assert.equal(result.positions[1].quantity_current, 55);
  assert.equal(result.positions[0].instrument_name, "AEQUS LIMITED");
});
test("HDFC parser rejects mismatched totals, duplicate ISINs and malformed dates", () => {
  assert.throws(() => parseHdfcText(statementText.replace("23950.20", "99999.00")), StatementParseError);
  assert.throws(() => parseHdfcText(statementText.replace("INE263A01024", "INE947N01017")), StatementParseError);
  assert.throws(() => parseHdfcText(statementText.replace("18-Dec-2026", "31-Feb-2026")), StatementParseError);
});
test("server extracts and imports a real PDF with a server-calculated digest", async () => {
  const db = fakeDb();
  const response = await onRequestPost({
    request: upload(makePdf(statementText.split("\n"))),
    env: { APP_ENV: "preview", TRADING_DB: db }, data: { identity: { email: "owner@example.test" } }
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
  const response = await onRequestPost({ request: upload(fakePdf()), env: { APP_ENV: "preview", TRADING_DB: fakeDb() } });
  assert.equal(response.status, 401);
});
test("PDF import rejects cross-origin requests without database writes", async () => {
  const db = fakeDb();
  const response = await onRequestPost({ request: upload(fakePdf(), "https://attacker.example"),
    env: { APP_ENV: "preview", TRADING_DB: db }, data: { identity: { email: "owner@example.test" } } });
  assert.equal(response.status, 403); assert.equal(db.batches.length, 0);
});
test("PDF import rejects non-PDF uploads and never persists them", async () => {
  const db = fakeDb(), form = new FormData();
  const invalidBytes = new TextEncoder().encode("not a pdf");
  form.append("statement", new File([invalidBytes], "holdings.pdf", { type: "application/pdf" }));
  form.append("expectedSha256", createHash("sha256").update(invalidBytes).digest("hex"));
  const request = new Request("https://preview.example/api/portfolio/import", {
    method: "POST", headers: { Origin: "https://preview.example" }, body: form });
  const response = await onRequestPost({ request, env: { APP_ENV: "preview", TRADING_DB: db }, data: { identity: { email: "owner@example.test" } } });
  assert.equal(response.status, 422); assert.equal((await response.json()).error, "invalid_pdf");
  assert.equal(db.batches.length, 0);
});
test("PDF import rejects legacy browser-supplied JSON", async () => {
  const db = fakeDb();
  const request = new Request("https://preview.example/api/portfolio/import", {
    method: "POST", headers: { Origin: "https://preview.example", "Content-Type": "application/json" }, body: "{}" });
  const response = await onRequestPost({ request, env: { APP_ENV: "preview", TRADING_DB: db }, data: { identity: { email: "owner@example.test" } } });
  assert.equal(response.status, 415); assert.equal(db.batches.length, 0);
});

test("PDF import rejects a digest different from the reviewed preview before any database write", async () => {
  const db = fakeDb();
  const form = new FormData();
  const bytes = makePdf(statementText.split("\\n"));
  form.append("statement", new File([bytes], "holdings.pdf", { type: "application/pdf" }));
  form.append("expectedSha256", "0".repeat(64));
  const request = new Request("https://preview.example/api/portfolio/import", {
    method: "POST", headers: { Origin: "https://preview.example" }, body: form
  });
  const response = await onRequestPost({ request, env: { APP_ENV: "preview", TRADING_DB: db },
    data: { identity: { email: "owner@example.test" } } });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error, "reviewed_pdf_digest_mismatch");
  assert.equal(db.batches.length, 0);
});
