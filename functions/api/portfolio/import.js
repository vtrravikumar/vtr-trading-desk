import { extractHdfcStatement, StatementParseError } from "./hdfc-parser.js";

const MAX_PDF_BYTES = 10 * 1024 * 1024;
const REQUIRED_SOURCE = "hdfc_sky";
function jsonError(error, status) { return Response.json({ error }, { status }); }
function safeFilename() {
  // Do not persist an uploaded filename; it may contain the account holder's name.
  return "hdfc-holding-statement.pdf";
}
function validPosition(position) {
  const fields = ["quantity_current", "quantity_free", "quantity_frozen", "closing_price_inr", "market_value_inr"];
  if (!/^[A-Z0-9]{12}$/.test(position.isin || "")) return false;
  if (fields.some((field) => !Number.isFinite(position[field]) || position[field] < 0)) return false;
  if (Math.abs(position.quantity_current - position.quantity_free - position.quantity_frozen) > 0.000001) return false;
  return Math.abs(position.quantity_current * position.closing_price_inr - position.market_value_inr) <= 0.02;
}
export async function onRequestPost({ request, env, data }) {
  if (new URL(request.url).hostname === "trading.vtrrk.in") return jsonError("production_import_disabled", 403);
  if (!env.TRADING_DB) return jsonError("database_unavailable", 503);
  if (!data?.identity?.email) return jsonError("authentication_required", 401);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return jsonError("same_origin_required", 403);
  if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("multipart/form-data;")) return jsonError("multipart_pdf_required", 415);
  const declaredLength = Number(request.headers.get("Content-Length") || 0);
  if (declaredLength > MAX_PDF_BYTES + 64 * 1024) return jsonError("payload_too_large", 413);
  let form;
  try { form = await request.formData(); } catch { return jsonError("invalid_multipart_body", 400); }
  const file = form.get("statement");
  if (!file || typeof file.arrayBuffer !== "function" || typeof file.name !== "string") return jsonError("statement_pdf_required", 400);
  if (file.size < 8 || file.size > MAX_PDF_BYTES) return jsonError("invalid_pdf_size", 413);
  if (form.getAll("statement").length !== 1 || [...form.keys()].some((key) => !["statement", "expectedSha256"].includes(key))) return jsonError("unexpected_upload_fields", 400);
  const expectedSha256 = form.get("expectedSha256");
  if (typeof expectedSha256 !== "string" || !/^[a-f0-9]{64}$/.test(expectedSha256)) return jsonError("review_digest_required", 400);
  let bytes;
  try { bytes = new Uint8Array(await file.arrayBuffer()); } catch { return jsonError("pdf_read_failed", 400); }
  if (bytes.length !== file.size || new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") return jsonError("invalid_pdf", 422);
  let digest;
  try {
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    digest = [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  } catch { return jsonError("source_digest_failed", 503); }
  if (digest !== expectedSha256) return Response.json({ error: "reviewed_pdf_digest_mismatch", expectedPrefix: expectedSha256.slice(0, 12), actualPrefix: digest.slice(0, 12), uploadedBytes: bytes.length }, { status: 409 });
  let parsed;
  try { parsed = await extractHdfcStatement(bytes); }
  catch (error) {
    const code = error instanceof StatementParseError ? error.code : "pdf_unreadable";
    return jsonError(code, 422);
  }
  if (!Array.isArray(parsed.positions) || parsed.positions.length < 1 || parsed.positions.length > 2000 ||
      parsed.positions.some((position) => !validPosition(position)) ||
      !Number.isFinite(parsed.reported_total_value_inr) ||
      Math.abs(parsed.calculated_total_value_inr - parsed.reported_total_value_inr) > 0.01) {
    return jsonError("statement_reconciliation_failed", 422);
  }
  const db = env.TRADING_DB, now = new Date().toISOString();
  const reported = parsed.reported_total_value_inr;
  const existing = await db.prepare("SELECT import_id FROM portfolio_imports WHERE source = ? AND source_sha256 = ?").bind(REQUIRED_SOURCE, digest).first();
  if (existing?.import_id) {
    const snapshot = await db.prepare("SELECT snapshot_id FROM portfolio_snapshots WHERE source_reference = ?").bind(existing.import_id).first();
    if (!snapshot?.snapshot_id) return jsonError("existing_import_snapshot_missing", 409);
    const enrich = parsed.positions.map((position) => db.prepare("UPDATE portfolio_positions SET instrument_name = ? WHERE snapshot_id = ? AND isin = ?").bind(position.instrument_name, snapshot.snapshot_id, position.isin));
    try {
      await db.batch(enrich);
      return Response.json({ status: "enriched", importId: existing.import_id, snapshotId: snapshot.snapshot_id,
        statementDate: parsed.valuation_date, holdingCount: parsed.positions.length, statementValue: reported,
        sourceSha256: digest, reconciliation: "matched" });
    } catch { return jsonError("portfolio_enrichment_failed", 503); }
  }
  const importId = crypto.randomUUID(), snapshotId = crypto.randomUUID();
  const statements = [
    db.prepare(`INSERT INTO portfolio_imports
      (import_id, source, statement_date, source_sha256, source_filename,
       reported_holding_value, parsed_holding_count, reconciliation_status,
       reconciliation_difference, imported_by, imported_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'matched', 0, ?, ?)`)
      .bind(importId, REQUIRED_SOURCE, parsed.valuation_date, digest, safeFilename(file.name),
        reported, parsed.positions.length, data.identity.email, now),
    db.prepare(`INSERT INTO portfolio_snapshots
      (snapshot_id, valuation_date, captured_at, source, source_reference,
       total_equity_value, completeness_status, exception_count)
      VALUES (?, ?, ?, 'hdfc_sky', ?, ?, 'complete', 0)`)
      .bind(snapshotId, parsed.valuation_date, now, importId, reported)
  ];
  for (const position of parsed.positions) {
    statements.push(db.prepare(`INSERT INTO portfolio_positions
      (position_id, snapshot_id, isin, symbol, instrument_name, quantity, average_cost,
       closing_price, market_value, valuation_status, asset_class, owner_classification)
      VALUES (?, ?, ?, NULL, ?, ?, NULL, ?, ?, 'valued', 'unclassified', 'unclassified')`)
      .bind(crypto.randomUUID(), snapshotId, position.isin, position.instrument_name, position.quantity_current,
        position.closing_price_inr, position.market_value_inr));
  }
  try {
    await db.batch(statements);
    return Response.json({
      status: "imported", importId, snapshotId, statementDate: parsed.valuation_date,
      holdingCount: parsed.positions.length, statementValue: reported,
      sourceSha256: digest, reconciliation: "matched"
    }, { status: 201 });
  } catch (error) {
    if (String(error?.message || "").includes("UNIQUE")) return jsonError("statement_already_imported", 409);
    console.error("Portfolio PDF import failed", { type: error?.name || "Error" });
    return jsonError("portfolio_import_failed", 503);
  }
}
