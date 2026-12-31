import { canWritePortfolioLedger } from "../../_shared/portfolio-ledger-access.js";

const fail = (error, status) => Response.json({ error }, { status });
const uuid = () => crypto.randomUUID();
const EPSILON = 1e-8;

export async function replayLedger(db, instrumentId) {
  const rows = await db.prepare(
    `SELECT transaction_id, trade_timestamp, side, quantity, unit_price, charges
       FROM portfolio_transactions WHERE instrument_id = ?
      ORDER BY trade_timestamp, created_at, transaction_id`
  ).bind(instrumentId).all();
  const opening = await db.prepare(
    `SELECT ob.as_of_date, ob.quantity,
            COALESCE(ob.average_cost, c.average_cost) AS average_cost,
            CASE WHEN ob.average_cost IS NOT NULL THEN ob.cost_basis_provenance
                 WHEN EXISTS (SELECT 1 FROM portfolio_cost_basis_reviews r
                   WHERE r.observation_id = c.observation_id AND r.review_status = 'accepted_as_reported')
                   THEN 'owner_attested_ai_retrieval'
                 ELSE COALESCE(c.provenance, ob.cost_basis_provenance) END AS cost_basis_provenance,
            CASE WHEN ob.average_cost IS NOT NULL THEN ob.cost_basis_confidence
                 WHEN EXISTS (SELECT 1 FROM portfolio_cost_basis_reviews r
                   WHERE r.observation_id = c.observation_id AND r.review_status = 'accepted_as_reported')
                   THEN 'owner_confirmed'
                 ELSE COALESCE(c.confidence, ob.cost_basis_confidence) END AS cost_basis_confidence
       FROM portfolio_opening_balances ob
       LEFT JOIN portfolio_cost_basis_observations c ON c.observation_id = (
         SELECT c2.observation_id FROM portfolio_cost_basis_observations c2
          WHERE c2.snapshot_id = ob.snapshot_id AND c2.position_id = ob.position_id
          ORDER BY c2.created_at DESC, c2.observation_id DESC LIMIT 1
       )
      WHERE ob.instrument_id = ?
      ORDER BY ob.as_of_date, ob.imported_at, ob.opening_balance_id LIMIT 1`
  ).bind(instrumentId).first();
  let quantity = Number(opening?.quantity || 0);
  let currentCostKnown = !opening || opening.average_cost != null;
  let totalCost = currentCostKnown && opening?.average_cost != null
    ? quantity * Number(opening.average_cost) : 0;
  // Unknown opening cost must remain unknown while any of that opening position
  // remains. Once the position is fully closed, a later buy starts a new cycle
  // with a known basis. Historical realised P&L remains unknown if any prior
  // disposal had an unknown basis.
  let realisedPnlKnown = currentCostKnown;
  let realisedPnl = realisedPnlKnown ? 0 : null;
  const transactions = rows.results || [];
  for (const tx of transactions) {
    const q = Number(tx.quantity), price = Number(tx.unit_price), charges = Number(tx.charges);
    if (tx.side === "buy") {
      quantity += q;
      if (currentCostKnown) totalCost += q * price + charges;
    } else {
      if (q - quantity > EPSILON) throw new Error("ledger_overdrawn");
      const averageCost = currentCostKnown && quantity > EPSILON ? totalCost / quantity : null;
      if (realisedPnlKnown && averageCost != null) {
        realisedPnl += q * (price - averageCost) - charges;
      } else {
        realisedPnl = null;
        realisedPnlKnown = false;
      }
      if (currentCostKnown && averageCost != null) totalCost -= q * averageCost;
      quantity -= q;
      if (quantity < EPSILON) { quantity = 0; totalCost = 0; currentCostKnown = true; }
    }
  }
  return { quantity, averageCost: quantity > EPSILON && currentCostKnown ? totalCost / quantity : null,
    investedValue: currentCostKnown ? totalCost : null,
    realisedPnl, transactionCount: transactions.length,
    openingBalance: opening ? { asOfDate: opening.as_of_date, quantity: Number(opening.quantity),
      averageCost: opening.average_cost == null ? null : Number(opening.average_cost),
      costBasisProvenance: opening.cost_basis_provenance, costBasisConfidence: opening.cost_basis_confidence } : null };
}

export async function onRequestPost({ request, env, data }) {
  if (!data?.identity?.email) return fail("authentication_required", 401);
  if (!canWritePortfolioLedger(env, data)) return fail("portfolio_ledger_writes_disabled", 403);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return fail("same_origin_required", 403);
  if (!env.TRADING_DB) return fail("database_unavailable", 503);
  if (!request.headers.get("Content-Type")?.toLowerCase().includes("application/json")) return fail("json_required", 415);
  let body;
  try { body = await request.json(); } catch { return fail("invalid_json", 400); }
  const allowed = ["instrumentId","tradeTimestamp","side","quantity","unitPrice","charges","currency","broker","brokerReference","idempotencyKey","note"];
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some((key) => !allowed.includes(key)) ||
      typeof body.instrumentId !== "string" || !body.instrumentId.trim() ||
      !["buy","sell"].includes(body.side) ||
      !Number.isFinite(body.quantity) || body.quantity <= 0 ||
      !Number.isFinite(body.unitPrice) || body.unitPrice <= 0 ||
      (body.charges != null && (!Number.isFinite(body.charges) || body.charges < 0)) ||
      typeof body.tradeTimestamp !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(body.tradeTimestamp) ||
      !Number.isFinite(Date.parse(body.tradeTimestamp)) ||
      typeof body.idempotencyKey !== "string" || body.idempotencyKey.length < 8 || body.idempotencyKey.length > 128 ||
      (body.currency != null && body.currency !== "INR") ||
      (body.broker != null && (typeof body.broker !== "string" || body.broker.length > 80)) ||
      (body.brokerReference != null && (typeof body.brokerReference !== "string" || body.brokerReference.length > 120)) ||
      (body.note != null && (typeof body.note !== "string" || body.note.length > 500))) return fail("invalid_transaction_payload", 400);

  const duplicate = await env.TRADING_DB.prepare(
    "SELECT transaction_id FROM portfolio_transactions WHERE idempotency_key = ?"
  ).bind(body.idempotencyKey).first();
  if (duplicate) return Response.json({ status: "duplicate", transactionId: duplicate.transaction_id });

  const instrument = await env.TRADING_DB.prepare(
    "SELECT instrument_id FROM portfolio_instruments WHERE instrument_id = ?"
  ).bind(body.instrumentId).first();
  if (!instrument) return fail("instrument_not_found", 404);
  let before;
  try { before = await replayLedger(env.TRADING_DB, body.instrumentId); }
  catch { return fail("ledger_integrity_error", 409); }
  // Interpret the transaction calendar date in the NSE/India market timezone.
  const tradeDateIST = new Date(Date.parse(body.tradeTimestamp) + 330 * 60 * 1000).toISOString().slice(0, 10);
  if (before.openingBalance && tradeDateIST <= before.openingBalance.asOfDate) {
    return fail("transaction_must_follow_opening_balance_date", 409);
  }
  if (body.side === "sell" && body.quantity - before.quantity > EPSILON) {
    return Response.json({ error: "insufficient_quantity", availableQuantity: before.quantity }, { status: 409 });
  }
  const transactionId = uuid();
  try {
    // Enforce sell quantity in the INSERT statement itself. The earlier replay
    // check is useful for a friendly response, but cannot protect against two
    // concurrent requests that both read the same available quantity.
    const appended = await env.TRADING_DB.prepare(
      `INSERT INTO portfolio_transactions
       (transaction_id,instrument_id,trade_timestamp,side,quantity,unit_price,charges,currency,
        broker,broker_reference,idempotency_key,note,created_by)
       SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?
        WHERE ? <> 'sell' OR ? <= (
          COALESCE((SELECT SUM(quantity) FROM portfolio_opening_balances WHERE instrument_id = ?), 0)
          + COALESCE((SELECT SUM(quantity) FROM portfolio_transactions WHERE instrument_id = ? AND side = 'buy'), 0)
          - COALESCE((SELECT SUM(quantity) FROM portfolio_transactions WHERE instrument_id = ? AND side = 'sell'), 0)
          + ?
        )`
    ).bind(transactionId, body.instrumentId, new Date(body.tradeTimestamp).toISOString(),
      body.side, body.quantity, body.unitPrice, body.charges || 0, body.currency || "INR",
      body.broker?.trim() || null, body.brokerReference?.trim() || null,
      body.idempotencyKey, body.note?.trim() || null, data.identity.email,
      body.side, body.quantity, body.instrumentId, body.instrumentId, body.instrumentId, EPSILON).run();
    if (Number(appended?.meta?.changes ?? appended?.changes ?? 0) !== 1) {
      const current = await replayLedger(env.TRADING_DB, body.instrumentId);
      return Response.json({ error: "insufficient_quantity", availableQuantity: current.quantity }, { status: 409 });
    }
  } catch (error) {
    if (String(error?.message || "").toLowerCase().includes("unique")) {
      const found = await env.TRADING_DB.prepare("SELECT transaction_id FROM portfolio_transactions WHERE idempotency_key = ?").bind(body.idempotencyKey).first();
      if (found) return Response.json({ status: "duplicate", transactionId: found.transaction_id });
    }
    console.error("Portfolio transaction append failed", { type: error?.name || "Error" });
    return fail("transaction_append_failed", 503);
  }
  const after = await replayLedger(env.TRADING_DB, body.instrumentId);
  return Response.json({ status: "recorded", transactionId, position: after,
    costMethod: "moving_weighted_average", createdBy: data.identity.email }, { status: 201 });
}

export async function onRequestGet({ request, env, data }) {
  if (!data?.identity?.email) return fail("authentication_required", 401);
  if (!env.TRADING_DB) return fail("database_unavailable", 503);
  const result = await env.TRADING_DB.prepare(
    `SELECT i.instrument_id, i.isin, i.symbol, i.instrument_name, i.asset_class,
            i.classification_status, c.provider_sector, c.provider, c.retrieved_at AS classification_retrieved_at
       FROM portfolio_instruments i
       LEFT JOIN portfolio_classification_observations c ON c.classification_observation_id = (
         SELECT c2.classification_observation_id FROM portfolio_classification_observations c2
          WHERE c2.instrument_id = i.instrument_id ORDER BY c2.retrieved_at DESC LIMIT 1)
      ORDER BY COALESCE(i.symbol, i.isin)`
  ).all();
  const positions = [];
  for (const row of result.results || []) {
    const ledger = await replayLedger(env.TRADING_DB, row.instrument_id);
    positions.push({ instrumentId: row.instrument_id, isin: row.isin, symbol: row.symbol,
      instrumentName: row.instrument_name, assetClass: row.asset_class,
      classificationStatus: row.classification_status, sector: row.provider_sector,
      classificationProvider: row.provider, classificationRetrievedAt: row.classification_retrieved_at,
      ...ledger });
  }
  return Response.json({ status: "ok", costMethod: "moving_weighted_average", positions });
}
