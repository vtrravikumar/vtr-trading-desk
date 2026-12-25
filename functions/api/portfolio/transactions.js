const fail = (error, status) => Response.json({ error }, { status });
const uuid = () => crypto.randomUUID();
const EPSILON = 1e-8;

async function replayLedger(db, instrumentId) {
  const rows = await db.prepare(
    `SELECT transaction_id, trade_timestamp, side, quantity, unit_price, charges
       FROM portfolio_transactions WHERE instrument_id = ?
      ORDER BY trade_timestamp, created_at, transaction_id`
  ).bind(instrumentId).all();
  let quantity = 0, totalCost = 0, realisedPnl = 0;
  const transactions = rows.results || [];
  for (const tx of transactions) {
    const q = Number(tx.quantity), price = Number(tx.unit_price), charges = Number(tx.charges);
    if (tx.side === "buy") {
      quantity += q;
      totalCost += q * price + charges;
    } else {
      if (q - quantity > EPSILON) throw new Error("ledger_overdrawn");
      const averageCost = quantity > EPSILON ? totalCost / quantity : 0;
      realisedPnl += q * (price - averageCost) - charges;
      totalCost -= q * averageCost;
      quantity -= q;
      if (quantity < EPSILON) { quantity = 0; totalCost = 0; }
    }
  }
  return { quantity, averageCost: quantity > EPSILON ? totalCost / quantity : null,
    investedValue: totalCost, realisedPnl, transactionCount: transactions.length };
}

export async function onRequestPost({ request, env, data }) {
  if (env.APP_ENV !== "preview") return fail("preview_only", 403);
  if (!data?.identity?.email) return fail("authentication_required", 401);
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
      typeof body.tradeTimestamp !== "string" || !Number.isFinite(Date.parse(body.tradeTimestamp)) ||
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
  if (body.side === "sell" && body.quantity - before.quantity > EPSILON) {
    return Response.json({ error: "insufficient_quantity", availableQuantity: before.quantity }, { status: 409 });
  }
  const transactionId = uuid();
  try {
    await env.TRADING_DB.prepare(
      `INSERT INTO portfolio_transactions
       (transaction_id,instrument_id,trade_timestamp,side,quantity,unit_price,charges,currency,
        broker,broker_reference,idempotency_key,note,created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(transactionId, body.instrumentId, new Date(body.tradeTimestamp).toISOString(),
      body.side, body.quantity, body.unitPrice, body.charges || 0, body.currency || "INR",
      body.broker?.trim() || null, body.brokerReference?.trim() || null,
      body.idempotencyKey, body.note?.trim() || null, data.identity.email).run();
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
  if (env.APP_ENV !== "preview") return fail("preview_only", 403);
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
