const MAX_BODY_BYTES = 256 * 1024;
const REQUIRED_SOURCE = "hdfc_sky";

function jsonError(error, status) {
  return Response.json({ error }, { status });
}

function decimal(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function validDigest(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

function validateImport(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "invalid_payload";
  const allowed = new Set(["source", "source_sha256", "source_filename", "valuation_date", "reconciliation_status", "summary", "positions", "exceptions"]);
  if (Object.keys(body).some((key) => !allowed.has(key))) return "unexpected_payload_field";
  if (body.source !== REQUIRED_SOURCE || !validDigest(body.source_sha256)) return "invalid_source_provenance";
  if (typeof body.source_filename !== "string" || !body.source_filename.toLowerCase().endsWith(".pdf") || body.source_filename.length > 160) return "invalid_source_filename";
  if (typeof body.valuation_date !== "string" || !/^\\d{4}-\\d{2}-\\d{2}$/.test(body.valuation_date) || Number.isNaN(Date.parse(`${body.valuation_date}T00:00:00Z`)) || new Date(`${body.valuation_date}T00:00:00Z`).toISOString().slice(0, 10) !== body.valuation_date) return "invalid_statement_date";
  if (body.reconciliation_status !== "matched_to_statement") return "statement_not_reconciled";
  if (!Array.isArray(body.positions) || body.positions.length < 1 || body.positions.length > 2000) return "invalid_holding_count";
  if (!Array.isArray(body.exceptions) || body.exceptions.length !== 0) return "statement_has_exceptions";
  const reported = decimal(body.summary?.reported_total_value_inr);
  const calculated = decimal(body.summary?.calculated_total_value_inr);
  const difference = decimal(body.summary?.difference_inr);
  if (reported === null || calculated === null || difference === null ||
      Math.abs(calculated - reported) > 0.01 ||
      Math.abs(difference) > 0.01) return "statement_total_mismatch";
  const seenIsins = new Set();
  let sum = 0;
  for (const row of body.positions) {
    if (!row || !/^[A-Z0-9]{12}$/.test(row.isin || "") || seenIsins.has(row.isin)) return "invalid_or_duplicate_isin";
    seenIsins.add(row.isin);
    const quantity = decimal(row.quantity_current);
    const free = decimal(row.quantity_free);
    const frozen = decimal(row.quantity_frozen);
    const price = decimal(row.closing_price_inr);
    const value = decimal(row.market_value_inr);
    if ([quantity, free, frozen, price, value].some((v) => v === null || v < 0) ||
        quantity !== free + frozen || Math.abs(quantity * price - value) > 0.02) return "invalid_holding_values";
    sum += value;
  }
  if (Math.abs(sum - reported) > 0.01) return "position_total_mismatch";
  return null;
}

export async function onRequestPost({ request, env, data }) {
  if (!env.TRADING_DB) return jsonError("database_unavailable", 503);
  if (!data?.identity?.email) return jsonError("authentication_required", 401);
  const origin = request.headers.get("Origin");
  if (!origin || origin !== new URL(request.url).origin) return jsonError("same_origin_required", 403);
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return jsonError("application_json_required", 415);
  }
  const declaredLength = Number(request.headers.get("Content-Length") || 0);
  if (declaredLength > MAX_BODY_BYTES) return jsonError("payload_too_large", 413);
  let raw;
  try {
    raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return jsonError("payload_too_large", 413);
  } catch {
    return jsonError("invalid_request_body", 400);
  }
  let body;
  try { body = JSON.parse(raw); } catch { return jsonError("invalid_json", 400); }
  const validationError = validateImport(body);
  if (validationError) return jsonError(validationError, 422);

  const db = env.TRADING_DB;
  const now = new Date().toISOString();
  const importId = crypto.randomUUID();
  const snapshotId = crypto.randomUUID();
  const status = "complete";
  const reported = Number(body.summary.reported_total_value_inr);
  const statements = [
    db.prepare(`INSERT INTO portfolio_imports
      (import_id, source, statement_date, source_sha256, source_filename,
       reported_holding_value, parsed_holding_count, reconciliation_status,
       reconciliation_difference, imported_by, imported_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'matched', ?, ?, ?)`)
      .bind(importId, REQUIRED_SOURCE, body.valuation_date, body.source_sha256,
        body.source_filename, reported, body.positions.length,
        Number(body.summary.difference_inr), data.identity.email, now),
    db.prepare(`INSERT INTO portfolio_snapshots
      (snapshot_id, valuation_date, captured_at, source, source_reference,
       total_equity_value, completeness_status, exception_count)
      VALUES (?, ?, ?, 'hdfc_sky', ?, ?, ?, 0)`)
      .bind(snapshotId, body.valuation_date, now, importId, reported, status)
  ];
  for (const row of body.positions) {
    const positionId = crypto.randomUUID();
    statements.push(db.prepare(`INSERT INTO portfolio_positions
      (position_id, snapshot_id, isin, symbol, quantity, average_cost,
       closing_price, market_value, valuation_status, asset_class, owner_classification)
      VALUES (?, ?, ?, NULL, ?, NULL, ?, ?, 'valued', 'unclassified', 'unclassified')`)
      .bind(positionId, snapshotId, row.isin, Number(row.quantity_current),
        Number(row.closing_price_inr), Number(row.market_value_inr)));
  }
  try {
    await db.batch(statements);
    return Response.json({
      status: "imported",
      importId,
      snapshotId,
      statementDate: body.valuation_date,
      holdingCount: body.positions.length,
      statementValue: reported,
      reconciliation: "matched",
      importedBy: data.identity.email
    }, { status: 201 });
  } catch (error) {
    const message = String(error?.message || "");
    if (message.includes("UNIQUE")) return jsonError("statement_already_imported", 409);
    console.error("Portfolio import failed", { type: error?.name || "Error" });
    return jsonError("portfolio_import_failed", 503);
  }
}
