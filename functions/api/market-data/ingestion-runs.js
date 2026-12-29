const fail = (error, status) => Response.json({ error }, { status });

export async function onRequestGet({ request, env, data }) {
  if (!data?.identity?.email) return fail("authentication_required", 401);
  const origin = request.headers.get("Origin");
  if ((origin && origin !== new URL(request.url).origin) ||
      request.headers.get("Sec-Fetch-Site") !== "same-origin") return fail("same_origin_required", 403);
  if (!env.TRADING_DB) return fail("database_unavailable", 503);
  try {
    const result = await env.TRADING_DB.prepare(`
      SELECT run_id,trigger_type,scheduled_at,started_at,completed_at,run_status,
        instruments_total,instruments_succeeded,instruments_empty,instruments_failed,
        candles_returned,candles_inserted,error_summary
      FROM upstox_ingestion_runs ORDER BY started_at DESC LIMIT 12
    `).all();
    return Response.json({ provider: "upstox", runs: result?.results || [] });
  } catch (error) {
    console.error("Upstox ingestion history unavailable", { type: error?.name || "Error" });
    return fail("ingestion_history_unavailable", 503);
  }
}
