import { buildInstrumentRegistryPlan } from "../../_shared/portfolio-instrument-registry.js";

const fail = (error, status) => Response.json({ error }, { status });
const POWERGRID_INVIT_ISIN = "INE0GGX23010";
// Closed immediately after the owner-approved one-time Production import.
const PRODUCTION_INSTRUMENT_REGISTRY_IMPORT_WINDOW_OPEN = false;

async function loadLatestStatement(db, snapshotId) {
  const snapshot = snapshotId
    ? await db.prepare("SELECT snapshot_id,valuation_date,captured_at,source,source_reference,total_equity_value,completeness_status FROM portfolio_snapshots WHERE snapshot_id=?").bind(snapshotId).first()
    : await db.prepare("SELECT snapshot_id,valuation_date,captured_at,source,source_reference,total_equity_value,completeness_status FROM portfolio_snapshots WHERE source='hdfc_sky' ORDER BY captured_at DESC LIMIT 1").first();
  if (!snapshot || snapshot.source !== "hdfc_sky") return { error: "hdfc_statement_snapshot_required" };
  const rows = await db.prepare(
    `SELECT p.position_id,p.snapshot_id,p.isin,p.instrument_name,p.quantity,p.closing_price,p.market_value,
            e.symbol AS nse_symbol,i.instrument_id AS existing_instrument_id,
            i.symbol AS existing_symbol,i.asset_class AS existing_asset_class
       FROM portfolio_positions p
       LEFT JOIN nse_market_eod_prices e
         ON e.isin=p.isin AND e.price_date=(
           SELECT MAX(e2.price_date) FROM nse_market_eod_prices e2
            WHERE e2.isin=p.isin
         )
       LEFT JOIN portfolio_instruments i ON i.isin=p.isin
      WHERE p.snapshot_id=?
      ORDER BY p.isin`
  ).bind(snapshot.snapshot_id).all();
  return { snapshot, positions: rows.results || [] };
}

function buildReport(snapshot, rows) {
  const plan = [], unresolved = [], conflicts = [], seen = new Set();
  for (const row of rows) {
    const normalizedIsin = String(row?.isin || "").toUpperCase();
    if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(normalizedIsin)) {
      unresolved.push({ isin: row?.isin || null, reason: "invalid_position_isin" }); continue;
    }
    if (seen.has(normalizedIsin)) {
      unresolved.push({ isin: normalizedIsin, reason: "duplicate_position_isin" }); continue;
    }
    seen.add(normalizedIsin);
    let item;
    try { item = buildInstrumentRegistryPlan([row])[0]; }
    catch (error) { unresolved.push({ isin: row.isin, reason: error.message }); continue; }
    const entry = { ...item, positionId: row.position_id, quantity: Number(row.quantity),
      existingInstrumentId: row.existing_instrument_id || null };
    if (row.existing_instrument_id && (row.existing_symbol !== item.symbol || row.existing_asset_class !== item.assetClass)) {
      conflicts.push({ isin: item.isin, expectedSymbol: item.symbol, existingSymbol: row.existing_symbol,
        expectedAssetClass: item.assetClass, existingAssetClass: row.existing_asset_class });
    }
    plan.push(entry);
  }
  return {
    snapshot: { snapshotId: snapshot.snapshot_id, statementDate: snapshot.valuation_date,
      source: snapshot.source, completenessStatus: snapshot.completeness_status,
      statementValue: Number(snapshot.total_equity_value), holdingCount: rows.length },
    expectedInstrumentCount: plan.length,
    alreadyRegisteredCount: plan.filter(x => x.existingInstrumentId).length,
    toRegisterCount: plan.filter(x => !x.existingInstrumentId).length,
    unresolved, conflicts, instruments: plan
  };
}

export async function onRequestGet({ request, env, data }) {
  if (!data?.identity?.email) return fail("authentication_required", 401);
  if (!env.TRADING_DB) return fail("database_unavailable", 503);
  const snapshotId = new URL(request.url).searchParams.get("snapshotId");
  const loaded = await loadLatestStatement(env.TRADING_DB, snapshotId);
  if (loaded.error) return fail(loaded.error, 404);
  return Response.json({ status: "dry_run", ...buildReport(loaded.snapshot, loaded.positions),
    costBasisPolicy: "not_imported_from_unverified_ai_analysis" });
}

export async function onRequestPost({ request, env, data }) {
  if (!data?.identity?.email) return fail("authentication_required", 401);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return fail("same_origin_required", 403);
  if (!env.TRADING_DB) return fail("database_unavailable", 503);
  if (!PRODUCTION_INSTRUMENT_REGISTRY_IMPORT_WINDOW_OPEN ||
      env.APP_ENV !== "production" ||
      env.ENABLE_INVESTMENT_LEDGER !== "true" ||
      env.ENABLE_PRODUCTION_INSTRUMENT_REGISTRY_IMPORT !== "true" ||
      String(data.identity.email).trim().toLowerCase() !== String(env.OWNER_EMAIL || "").trim().toLowerCase()) {
    return fail("production_instrument_registry_import_disabled", 403);
  }
  if (!request.headers.get("Content-Type")?.toLowerCase().includes("application/json")) return fail("json_required", 415);
  let body;
  try { body = await request.json(); } catch { return fail("invalid_json", 400); }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(key => !["snapshotId","expectedHoldingCount","confirmation"].includes(key)) ||
      typeof body.snapshotId !== "string" || !Number.isInteger(body.expectedHoldingCount) ||
      body.confirmation !== "REGISTER_CANONICAL_INSTRUMENTS") return fail("invalid_confirmation", 400);
  const loaded = await loadLatestStatement(env.TRADING_DB, body.snapshotId);
  if (loaded.error) return fail(loaded.error, 404);
  if (loaded.snapshot.completeness_status !== "complete" || loaded.positions.length !== body.expectedHoldingCount) {
    return fail("statement_count_or_completeness_mismatch", 409);
  }
  const report = buildReport(loaded.snapshot, loaded.positions);
  if (report.unresolved.length || report.conflicts.length || report.expectedInstrumentCount !== body.expectedHoldingCount) {
    return Response.json({ error: "instrument_registry_reconciliation_failed", report }, { status: 409 });
  }
  const missing = report.instruments.filter(item => !item.existingInstrumentId);
  if (!missing.length) return Response.json({ status: "already_registered", report });
  const now = new Date().toISOString();
  const statements = missing.map(item => env.TRADING_DB.prepare(
    `INSERT INTO portfolio_instruments
      (instrument_id,isin,exchange,symbol,instrument_name,asset_class,instrument_status,classification_status,created_at,updated_at)
     VALUES (?,?,?, ?,?,?,'active','pending',?,?)`
  ).bind(crypto.randomUUID(),item.isin,item.exchange,item.symbol,item.instrumentName,item.assetClass,now,now));
  try {
    await env.TRADING_DB.batch(statements);
    return Response.json({ status: "registered", registeredCount: missing.length,
      snapshotId: loaded.snapshot.snapshot_id, statementDate: loaded.snapshot.valuation_date,
      costBasisImported: false, classificationStatus: "pending" }, { status: 201 });
  } catch (error) {
    console.error("Production instrument registry import failed", { type: error?.name || "Error" });
    return fail("instrument_registry_import_failed", 503);
  }
}
