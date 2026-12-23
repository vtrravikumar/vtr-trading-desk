export async function onRequestGet({ env, data }) {
  if (!data?.identity?.email) return Response.json({ error: "authentication_required" }, { status: 401 });
  if (!env.TRADING_DB) return Response.json({ status: "not_configured", complete: false, message: "Portfolio database is not connected." }, { status: 503 });
  try {
    const snapshot = await env.TRADING_DB.prepare(
      `SELECT snapshot_id, valuation_date, captured_at, total_equity_value, completeness_status, exception_count, source
       FROM portfolio_snapshots ORDER BY captured_at DESC LIMIT 1`
    ).first();
    if (!snapshot) return Response.json({ status: "empty", complete: false, positions: [], message: "No portfolio statement has been imported." });
    const result = await env.TRADING_DB.prepare(
      `SELECT position_id, isin, symbol, instrument_name, quantity, average_cost, closing_price, market_value, valuation_status, asset_class, sector, owner_classification
       FROM portfolio_positions WHERE snapshot_id = ? ORDER BY COALESCE(symbol, isin)`
    ).bind(snapshot.snapshot_id).all();
    const positions = (result.results || []).map((row) => ({
      id: row.position_id, isin: row.isin, symbol: row.symbol, instrumentName: row.instrument_name,
      quantity: row.quantity, averageCost: row.average_cost,
      closePrice: row.closing_price, marketValue: row.market_value,
      valuationStatus: row.valuation_status, assetClass: row.asset_class,
      sector: row.sector, ownerClassification: row.owner_classification
    }));
    return Response.json({
      status: snapshot.completeness_status,
      complete: snapshot.completeness_status === "complete" && snapshot.exception_count === 0,
      snapshot: { id: snapshot.snapshot_id, valuationDate: snapshot.valuation_date,
        capturedAt: snapshot.captured_at, equityValue: snapshot.total_equity_value,
        exceptionCount: snapshot.exception_count, source: snapshot.source },
      positionCount: positions.length, positions
    });
  } catch (error) {
    console.error("Portfolio summary read failed", { type: error?.name || "Error" });
    return Response.json({ status: "unavailable", complete: false, message: "Portfolio data could not be read." }, { status: 503 });
  }
}
