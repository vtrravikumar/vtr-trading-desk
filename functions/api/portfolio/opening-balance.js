const fail = (error, status) => Response.json({ error }, { status });
const uuid = () => crypto.randomUUID();

// This is a separate, explicitly approved one-time Production operation.
// Keep closed until the dry-run has been reviewed and the owner approves the write.
const PRODUCTION_OPENING_BALANCE_IMPORT_WINDOW_OPEN = false;
const EXPECTED_SNAPSHOT_ID = "37cf37e2-a846-4465-9ab7-b3471ed4ddbe";

function isOwner(data, env) {
  const email = String(data?.identity?.email || "").trim().toLowerCase();
  const owner = String(env?.OWNER_EMAIL || "").trim().toLowerCase();
  return Boolean(email && owner && email === owner);
}

async function loadOpeningSnapshot(db, snapshotId) {
  const snapshot = await db.prepare(
    `SELECT snapshot_id,valuation_date,source,completeness_status,total_equity_value
       FROM portfolio_snapshots WHERE snapshot_id=?`
  ).bind(snapshotId).first();
  if (!snapshot) return { error: "snapshot_not_found" };
  const result = await db.prepare(
    `SELECT p.position_id,p.isin,p.symbol,p.instrument_name,p.quantity,p.market_value,
            i.instrument_id,i.symbol AS canonical_symbol,i.asset_class
       FROM portfolio_positions p
       LEFT JOIN portfolio_instruments i ON i.isin=p.isin
      WHERE p.snapshot_id=? ORDER BY p.isin`
  ).bind(snapshotId).all();
  return { snapshot, positions: result.results || [] };
}

async function buildDryRun(db, loaded) {
  const { snapshot, positions } = loaded;
  const unresolved = [];
  const conflicts = [];
  const seen = new Set();
  for (const p of positions) {
    const isin = String(p.isin || "").trim().toUpperCase();
    if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) {
      unresolved.push({ positionId: p.position_id, isin: p.isin || null, reason: "invalid_position_isin" });
      continue;
    }
    if (seen.has(isin)) {
      unresolved.push({ positionId: p.position_id, isin, reason: "duplicate_position_isin" });
      continue;
    }
    seen.add(isin);
    if (!p.instrument_id) unresolved.push({ positionId: p.position_id, isin, reason: "instrument_not_registered" });
    if (!Number.isFinite(Number(p.quantity)) || Number(p.quantity) <= 0) {
      unresolved.push({ positionId: p.position_id, isin, reason: "invalid_position_quantity" });
    }
    if (p.instrument_id && p.symbol && p.canonical_symbol && p.symbol !== p.canonical_symbol) {
      conflicts.push({ isin, statementSymbol: p.symbol, canonicalSymbol: p.canonical_symbol });
    }
  }
  const counts = await db.prepare(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN snapshot_id=? THEN 1 ELSE 0 END) AS snapshot_count
       FROM portfolio_opening_balances`
  ).bind(snapshot.snapshot_id).first();
  const alreadyImportedCount = Number(counts?.snapshot_count || 0);
  const existingOpeningBalanceCount = Number(counts?.total || 0);
  const validSnapshot = snapshot.source === "hdfc_sky" &&
    snapshot.completeness_status === "complete" &&
    snapshot.snapshot_id === EXPECTED_SNAPSHOT_ID;
  if (!validSnapshot) unresolved.push({ reason: "snapshot_not_approved_complete_hdfc_snapshot" });
  const expectedInstrumentCount = positions.length;
  const toImportCount = unresolved.length || conflicts.length || alreadyImportedCount || existingOpeningBalanceCount
    ? 0 : expectedInstrumentCount;
  return {
    snapshot: {
      snapshotId: snapshot.snapshot_id,
      statementDate: snapshot.valuation_date,
      source: snapshot.source,
      completenessStatus: snapshot.completeness_status,
      statementValue: snapshot.total_equity_value == null ? null : Number(snapshot.total_equity_value),
      holdingCount: positions.length
    },
    expectedInstrumentCount,
    registeredInstrumentCount: positions.filter(p => Boolean(p.instrument_id)).length,
    alreadyImportedCount,
    existingOpeningBalanceCount,
    toImportCount,
    unresolved,
    conflicts,
    costBasisPolicy: "unknown_not_imported_from_ai_analysis",
    positions: positions.map(p => ({
      positionId: p.position_id,
      isin: p.isin,
      symbol: p.canonical_symbol || p.symbol || null,
      instrumentId: p.instrument_id || null,
      assetClass: p.asset_class || null,
      quantity: Number(p.quantity),
      statementMarketValue: p.market_value == null ? null : Number(p.market_value),
      openingAverageCost: null,
      costBasisProvenance: "unknown",
      costBasisConfidence: "unknown"
    }))
  };
}

export async function onRequestGet({ request, env, data }) {
  if (env.APP_ENV !== "production") return fail("production_only", 403);
  if (!data?.identity?.email) return fail("authentication_required", 401);
  if (!isOwner(data, env)) return fail("owner_only", 403);
  if (!env.TRADING_DB) return fail("database_unavailable", 503);
  const snapshotId = new URL(request.url).searchParams.get("snapshotId");
  if (snapshotId !== EXPECTED_SNAPSHOT_ID) return fail("approved_snapshot_id_required", 400);
  const loaded = await loadOpeningSnapshot(env.TRADING_DB, snapshotId);
  if (loaded.error) return fail(loaded.error, 404);
  const report = await buildDryRun(env.TRADING_DB, loaded);
  return Response.json({
    status: report.unresolved.length || report.conflicts.length || report.toImportCount === 0
      ? "dry_run_blocked" : "dry_run",
    ...report
  });
}

export async function onRequestPost({ request, env, data }) {
  if (env.APP_ENV !== "production") return fail("production_only", 403);
  if (!data?.identity?.email) return fail("authentication_required", 401);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return fail("same_origin_required", 403);
  if (!isOwner(data, env)) return fail("owner_only", 403);
  if (!env.TRADING_DB) return fail("database_unavailable", 503);
  if (!PRODUCTION_OPENING_BALANCE_IMPORT_WINDOW_OPEN ||
      env.ENABLE_PRODUCTION_OPENING_BALANCE_IMPORT !== "true" ||
      env.ENABLE_PRODUCTION_LEDGER_WRITES !== "false") {
    return fail("production_opening_balance_import_disabled", 403);
  }
  if (!request.headers.get("Content-Type")?.toLowerCase().includes("application/json")) return fail("json_required", 415);
  let body;
  try { body = await request.json(); } catch { return fail("invalid_json", 400); }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(k => !["snapshotId","expectedHoldingCount","confirmation"].includes(k)) ||
      body.snapshotId !== EXPECTED_SNAPSHOT_ID ||
      body.expectedHoldingCount !== 19 ||
      body.confirmation !== "IMPORT_HDFC_OPENING_BALANCES") return fail("invalid_confirmation", 400);
  const loaded = await loadOpeningSnapshot(env.TRADING_DB, body.snapshotId);
  if (loaded.error) return fail(loaded.error, 404);
  const report = await buildDryRun(env.TRADING_DB, loaded);
  if (report.unresolved.length || report.conflicts.length ||
      report.expectedInstrumentCount !== body.expectedHoldingCount ||
      report.registeredInstrumentCount !== body.expectedHoldingCount ||
      report.alreadyImportedCount || report.existingOpeningBalanceCount ||
      report.toImportCount !== body.expectedHoldingCount) {
    return Response.json({ error: "opening_balance_reconciliation_failed", report }, { status: 409 });
  }
  const now = new Date().toISOString();
  const statements = loaded.positions.map(p => env.TRADING_DB.prepare(
    `INSERT INTO portfolio_opening_balances
      (opening_balance_id,snapshot_id,position_id,instrument_id,as_of_date,quantity,average_cost,
       cost_basis_provenance,cost_basis_confidence,source_artifact_id,imported_at,imported_by)
     VALUES (?,?,?,?,?,?,NULL,'unknown','unknown',NULL,?,?)`
  ).bind(uuid(), loaded.snapshot.snapshot_id, p.position_id, p.instrument_id,
    loaded.snapshot.valuation_date, Number(p.quantity), now, data.identity.email));
  try {
    await env.TRADING_DB.batch(statements);
  } catch (error) {
    console.error("Production opening balance import failed", { type: error?.name || "Error" });
    return fail("opening_balance_import_failed", 503);
  }
  return Response.json({
    status: "opening_balances_imported",
    snapshotId: loaded.snapshot.snapshot_id,
    asOfDate: loaded.snapshot.valuation_date,
    source: loaded.snapshot.source,
    positionsImported: statements.length,
    costBasisImported: false,
    costBasisPolicy: "unknown_not_imported_from_ai_analysis",
    importedAt: now,
    importedBy: data.identity.email
  }, { status: 201 });
}
