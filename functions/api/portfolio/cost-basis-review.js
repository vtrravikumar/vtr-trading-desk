const err = (error, status) => Response.json({ error }, { status });
const STATUSES = new Set(["accepted_as_reported", "rejected", "needs_evidence"]);
const EVIDENCE = new Set(["broker_statement_reference", "transaction_ledger_reference", "owner_attestation"]);

export async function onRequestPost({ request, env, data }) {
  if (env.ENABLE_INVESTMENT_LEDGER !== "true") return err("preview_only", 403);
  if (!data?.identity?.email) return err("authentication_required", 401);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return err("same_origin_required", 403);
  if (!env.TRADING_DB) return err("database_unavailable", 503);
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 16 * 1024) return err("payload_too_large", 413);
  if (!request.headers.get("Content-Type")?.toLowerCase().includes("application/json")) return err("json_required", 415);
  let body;
  try { body = await request.json(); } catch { return err("invalid_json", 400); }
  const allowed = ["observationId", "status", "evidenceType", "evidenceReference", "observedIsin", "observedQuantity", "note"];
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some((key) => !allowed.includes(key)) ||
      typeof body.observationId !== "string" || !body.observationId.trim() ||
      !STATUSES.has(body.status) || !EVIDENCE.has(body.evidenceType) ||
      typeof body.evidenceReference !== "string" || !body.evidenceReference.trim() || body.evidenceReference.length > 500 ||
      typeof body.observedIsin !== "string" || !/^[A-Za-z0-9]{12}$/.test(body.observedIsin) ||
      !Number.isFinite(body.observedQuantity) || body.observedQuantity < 0 ||
      (body.note != null && (typeof body.note !== "string" || body.note.length > 1000))) return err("invalid_review_payload", 400);

  const observation = await env.TRADING_DB.prepare(
    `SELECT c.observation_id, c.snapshot_id, c.position_id, p.isin, p.quantity
       FROM portfolio_cost_basis_observations c
       JOIN portfolio_positions p ON p.position_id = c.position_id AND p.snapshot_id = c.snapshot_id
      WHERE c.observation_id = ? LIMIT 1`
  ).bind(body.observationId.trim()).first();
  if (!observation) return err("observation_not_found", 404);
  if ((observation.isin || "").toUpperCase() !== body.observedIsin.toUpperCase() ||
      Math.abs(Number(observation.quantity) - body.observedQuantity) > 0.000001) {
    return err("exact_isin_quantity_match_required", 409);
  }

  const reviewId = crypto.randomUUID();
  const reviewedAt = new Date().toISOString();
  try {
    await env.TRADING_DB.prepare(
      `INSERT INTO portfolio_cost_basis_reviews
        (review_id, observation_id, snapshot_id, position_id, review_status, reviewer,
         reviewed_at, evidence_type, evidence_reference, observed_isin, observed_quantity, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(reviewId, observation.observation_id, observation.snapshot_id, observation.position_id,
      body.status, data.identity.email, reviewedAt, body.evidenceType, body.evidenceReference.trim(),
      body.observedIsin.toUpperCase(), body.observedQuantity, body.note?.trim() || null).run();
  } catch (error) {
    console.error("Cost basis review append failed", { type: error?.name || "Error" });
    return err("review_append_failed", 503);
  }
  return Response.json({ status: "recorded", reviewId, reviewedAt,
    reviewer: data.identity.email, confidenceChanged: false }, { status: 201 });
}
