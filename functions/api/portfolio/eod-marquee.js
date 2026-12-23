export async function onRequestGet({ env, data }) {
  if (!data?.identity?.email) return Response.json({ error: "authentication_required" }, { status: 401 });
  if (!env.TRADING_DB) return Response.json({ status: "not_configured", complete: false, positions: [] }, { status: 503 });
  try {
    const valuation = await env.TRADING_DB.prepare(
      `SELECT valuation_id, valuation_date, calculated_at, completeness_status,
              valued_position_count, unresolved_position_count, price_source
         FROM portfolio_valuations
        ORDER BY valuation_date DESC, calculated_at DESC LIMIT 1`
    ).first();
    if (!valuation) return Response.json({ status: "empty", complete: false, positions: [], message: "No verified EOD valuation is available yet." });
    const result = await env.TRADING_DB.prepare(
      `SELECT p.symbol, p.instrument_name, l.isin, l.quantity, l.close_price, l.price_date,
              (SELECT o.previous_close
                 FROM portfolio_price_observations o
                WHERE o.isin = l.isin AND o.price_date = l.price_date
                  AND o.source = 'nse_udiff_final_bhavcopy'
                ORDER BY o.observed_at DESC LIMIT 1) AS previous_close,
              l.status
         FROM portfolio_valuation_lines l
         JOIN portfolio_positions p ON p.position_id = l.position_id
        WHERE l.valuation_id = ? AND l.status = 'valued'
        ORDER BY COALESCE(p.symbol, l.isin)`
    ).bind(valuation.valuation_id).all();
    const positions = (result.results || []).map((row) => ({
      symbol: row.symbol, name: row.instrument_name, isin: row.isin,
      quantity: Number(row.quantity), closePrice: Number(row.close_price),
      previousClose: row.previous_close == null ? null : Number(row.previous_close),
      change: row.previous_close == null ? null : Number(row.close_price) - Number(row.previous_close),
      changePercent: row.previous_close == null || Number(row.previous_close) === 0
        ? null : (Number(row.close_price) - Number(row.previous_close)) / Number(row.previous_close) * 100,
      priceDate: row.price_date
    }));
    return Response.json({
      status: valuation.completeness_status,
      complete: valuation.completeness_status === "complete" && Number(valuation.unresolved_position_count) === 0,
      valuation: { id: valuation.valuation_id, date: valuation.valuation_date,
        calculatedAt: valuation.calculated_at, source: valuation.price_source,
        valuedCount: Number(valuation.valued_position_count),
        exceptionCount: Number(valuation.unresolved_position_count) },
      positionCount: positions.length, positions
    });
  } catch (error) {
    console.error("EOD marquee read failed", { type: error?.name || "Error" });
    return Response.json({ status: "unavailable", complete: false, positions: [] }, { status: 503 });
  }
}
