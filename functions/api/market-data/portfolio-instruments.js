const fail = (error, status) => Response.json({ error }, { status });

export async function onRequestGet({ request, env, data }) {
  if (!["preview", "production"].includes(env.APP_ENV)) return fail("unsupported_environment", 403);
  if (!data?.identity?.email) return fail("authentication_required", 401);
  const origin = request.headers.get("Origin");
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if ((origin && origin !== new URL(request.url).origin) || fetchSite !== "same-origin") {
    return fail("same_origin_required", 403);
  }
  const db = env.TRADING_DB;
  if (!db) return fail("database_unavailable", 503);
  const result = await db.prepare(`
    SELECT p.isin, COALESCE(i.symbol, p.symbol) AS symbol,
           COALESCE(i.instrument_name, p.instrument_name) AS instrumentName,
           i.asset_class AS assetClass, i.exchange
    FROM portfolio_positions p
    JOIN portfolio_instruments i ON i.isin = p.isin
    WHERE p.snapshot_id = (
      SELECT snapshot_id FROM portfolio_snapshots
      ORDER BY captured_at DESC, created_at DESC LIMIT 1
    )
      AND p.quantity > 0
      AND i.exchange = 'NSE'
      AND i.instrument_status = 'active'
    ORDER BY COALESCE(i.symbol, p.symbol), p.isin
  `).all();
  const instruments = (result?.results || []).map(row => ({
    isin: row.isin,
    instrumentKey: `NSE_EQ|${row.isin}`,
    symbol: row.symbol,
    instrumentName: row.instrumentName,
    assetClass: row.assetClass
  })).filter(row => /^[A-Z0-9]{12}$/.test(row.isin || ""));
  return Response.json({
    provider: "upstox",
    snapshotScope: "latest_active_portfolio_positions",
    count: instruments.length,
    instruments
  });
}
