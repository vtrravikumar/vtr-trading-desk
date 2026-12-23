import { extractHdfcStatement, StatementParseError } from "./hdfc-parser.js";

const MAX_PDF_BYTES = 10 * 1024 * 1024;
function error(code, status) { return Response.json({ error: code }, { status }); }
function validPosition(position) {
  return /^[A-Z0-9]{12}$/.test(position.isin || "") &&
    ["quantity_current", "quantity_free", "quantity_frozen", "closing_price_inr", "market_value_inr"]
      .every((key) => Number.isFinite(position[key]) && position[key] >= 0) &&
    Math.abs(position.quantity_current - position.quantity_free - position.quantity_frozen) <= 0.000001 &&
    Math.abs(position.quantity_current * position.closing_price_inr - position.market_value_inr) <= 0.02;
}
export async function onRequestPost({ request, data }) {
  if (!data?.identity?.email) return error("authentication_required", 401);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return error("same_origin_required", 403);
  if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("multipart/form-data;")) return error("multipart_pdf_required", 415);
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > MAX_PDF_BYTES + 64 * 1024) return error("payload_too_large", 413);
  let form;
  try { form = await request.formData(); } catch { return error("invalid_multipart_body", 400); }
  const file = form.get("statement");
  if (!file || typeof file.arrayBuffer !== "function" || typeof file.name !== "string" ||
      form.getAll("statement").length !== 1 || [...form.keys()].some((key) => key !== "statement")) {
    return error("statement_pdf_required", 400);
  }
  if (file.size < 8 || file.size > MAX_PDF_BYTES) return error("invalid_pdf_size", 413);
  let bytes;
  try { bytes = new Uint8Array(await file.arrayBuffer()); } catch { return error("pdf_read_failed", 400); }
  if (bytes.length !== file.size || new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") return error("invalid_pdf", 422);
  // PDF.js may transfer/detach the supplied ArrayBuffer while parsing.
  // Capture size and digest before handing the bytes to the parser.
  const uploadedByteLength = bytes.byteLength;
  let sourceSha256;
  try {
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    sourceSha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  } catch { return error("source_digest_failed", 503); }
  let parsed;
  try { parsed = await extractHdfcStatement(bytes); }
  catch (cause) { return error(cause instanceof StatementParseError ? cause.code : "pdf_unreadable", 422); }
  if (!Array.isArray(parsed.positions) || parsed.positions.length < 1 || parsed.positions.length > 2000 ||
      parsed.positions.some((position) => !validPosition(position)) ||
      !Number.isFinite(parsed.reported_total_value_inr) ||
      Math.abs(parsed.calculated_total_value_inr - parsed.reported_total_value_inr) > 0.01) {
    return error("statement_reconciliation_failed", 422);
  }
  return Response.json({
    status: "preview",
    apiBuild: "td013-preview-runtime-identity",
    statementDate: parsed.valuation_date,
    holdingCount: parsed.positions.length,
    statementValue: parsed.reported_total_value_inr,
    calculatedValue: parsed.calculated_total_value_inr,
    reconciliation: "matched",
    sourceSha256,
    fileSize: file.size,
    bufferBytes: uploadedByteLength,
    positions: parsed.positions.map((position) => ({
      isin: position.isin,
      instrumentName: position.instrument_name,
      quantity: position.quantity_current,
      closingPrice: position.closing_price_inr,
      marketValue: position.market_value_inr
    }))
  });
}
