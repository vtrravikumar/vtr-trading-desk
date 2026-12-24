import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost as previewPost } from "../functions/api/portfolio/preview.js";
import { onRequestPost as importPost } from "../functions/api/portfolio/import.js";

const statementLines = [
  "Holding Statement As on 18-Dec-2026",
  "1 AEQUS LIMITED-EQ INE947N01017 3.00 3.00 0.00 0.00 0.00 0.00 0.00 0.00 0.00 228.40 685.20",
  "2 BHARAT ELECTRONIC-EQ INE263A01024 55.00 55.00 0.00 0.00 0.00 0.00 0.00 0.00 0.00 423.00 23265.00",
  "Total Value (Rs.) of Holdings: 23950.20"
];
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
  return new Uint8Array(new TextEncoder().encode(pdf));
}
function requestFor(path, origin = "https://preview.example") {
  const form = new FormData();
  form.append("statement", new File([makePdf(statementLines)], "private-name-holding.pdf", { type: "application/pdf" }));
  return new Request("https://preview.example" + path, { method: "POST", headers: { Origin: origin }, body: form });
}
test("owner PDF preview returns reconciled rows and digest without a database binding", async () => {
  const response = await previewPost({
    request: requestFor("/api/portfolio/preview"),
    data: { identity: { email: "owner@example.test" } },
    env: {}
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "preview");
  assert.equal(body.apiBuild, "td013-preview-runtime-identity");
  assert.ok(body.fileSize > 0);
  assert.equal(body.bufferBytes, body.fileSize);
  assert.equal(body.statementDate, "2026-12-18");
  assert.equal(body.holdingCount, 2);
  assert.equal(body.statementValue, 23950.2);
  assert.equal(body.reconciliation, "matched");
  assert.match(body.sourceSha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(body.positions.map((position) => position.isin), ["INE947N01017", "INE263A01024"]);
  assert.equal(body.positions[0].instrumentName, "AEQUS LIMITED");
});
test("PDF preview requires owner authentication and same-origin requests", async () => {
  const unauthorised = await previewPost({ request: requestFor("/api/portfolio/preview"), env: {}, data: {} });
  assert.equal(unauthorised.status, 401);
  const crossOrigin = await previewPost({
    request: requestFor("/api/portfolio/preview", "https://attacker.example"),
    env: {}, data: { identity: { email: "owner@example.test" } }
  });
  assert.equal(crossOrigin.status, 403);
});
test("Production import is blocked at the API boundary", async () => {
  const form = new FormData();
  form.append("statement", new File([makePdf(statementLines)], "statement.pdf", { type: "application/pdf" }));
  const request = new Request("https://trading.vtrrk.in/api/portfolio/import", {
    method: "POST", headers: { Origin: "https://trading.vtrrk.in" }, body: form
  });
  const response = await importPost({
    request, env: { APP_ENV: "production", TRADING_DB: { batch: async () => { throw new Error("must not write"); } } },
    data: { identity: { email: "owner@example.test" } }
  });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, "preview_only");
});
