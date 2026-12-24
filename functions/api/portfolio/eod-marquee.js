export async function onRequestGet({ env, data }) {
  if (!data?.identity?.email) return Response.json({ error: "authentication_required" }, { status: 401 });
  if (!env.TRADING_DB) return Response.json({ status: "not_configured", complete: false, marketRows: [] }, { status: 503 });
  try {
    const latestMarketDate = await env.TRADING_DB.prepare(
      "SELECT MAX(price_date) AS price_date FROM nse_market_eod_prices"
    ).first();
    if (!latestMarketDate?.price_date) {
      return Response.json({ status: "empty", complete: false, marketRows: [],
        message: "No market-wide NSE EQ EOD prices have been imported yet." });
    }
    const marketResult = await env.TRADING_DB.prepare(
      `SELECT m.symbol, m.isin, m.close_price, m.previous_close, m.price_date,
              m.traded_volume,
              CASE WHEN EXISTS (
                SELECT 1 FROM portfolio_positions pp
                 WHERE pp.snapshot_id = (SELECT snapshot_id FROM portfolio_snapshots ORDER BY captured_at DESC LIMIT 1)
                   AND pp.isin = m.isin
              ) THEN 1 ELSE 0 END AS is_portfolio
         FROM nse_market_eod_prices m
        WHERE m.price_date = ?
        ORDER BY m.symbol, m.isin`
    ).bind(latestMarketDate.price_date).all();
    const marketRows = (marketResult.results || []).map(row => ({
      symbol: row.symbol, isin: row.isin,
      closePrice: Number(row.close_price),
      previousClose: row.previous_close == null ? null : Number(row.previous_close),
      change: row.previous_close == null ? null : Number(row.close_price) - Number(row.previous_close),
      changePercent: row.previous_close == null || Number(row.previous_close) === 0
        ? null : (Number(row.close_price) - Number(row.previous_close)) / Number(row.previous_close) * 100,
      tradedVolume: Number(row.traded_volume), priceDate: row.price_date,
      isPortfolio: Number(row.is_portfolio) === 1
    }));
    const valuation = await env.TRADING_DB.prepare(
      `SELECT valuation_id, valuation_date, calculated_at, completeness_status,
              valued_position_count, unresolved_position_count, price_source
         FROM portfolio_valuations
        ORDER BY valuation_date DESC, calculated_at DESC LIMIT 1`
    ).first();
    return Response.json({
      status: valuation?.completeness_status || "market_data_ready",
      complete: Boolean(valuation && valuation.completeness_status === "complete" && Number(valuation.unresolved_position_count) === 0),
      market: { date: latestMarketDate.price_date, source: "nse_udiff_final_bhavcopy", series: "EQ",
        count: marketRows.length, portfolioCount: marketRows.filter(row => row.isPortfolio).length },
      valuation: valuation ? { id: valuation.valuation_id, date: valuation.valuation_date,
        calculatedAt: valuation.calculated_at, source: valuation.price_source,
        valuedCount: Number(valuation.valued_position_count),
        exceptionCount: Number(valuation.unresolved_position_count) } : null,
      marketRows
    });
  } catch (error) {
    console.error("NSE EOD market marquee read failed", { type: error?.name || "Error" });
    return Response.json({ status: "unavailable", complete: false, marketRows: [] }, { status: 503 });
  }
}
