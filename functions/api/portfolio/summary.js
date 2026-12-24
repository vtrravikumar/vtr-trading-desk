export async function onRequestGet({ env, data }) {
  if (!data?.identity?.email) return Response.json({ error: "authentication_required" }, { status: 401 });
  if (!env.TRADING_DB) return Response.json({ status: "not_configured", complete: false, message: "Portfolio database is not connected." }, { status: 503 });
  try {
    const snapshot = await env.TRADING_DB.prepare(
      `SELECT snapshot_id, valuation_date, captured_at, total_equity_value, completeness_status, exception_count, source
       FROM portfolio_snapshots ORDER BY captured_at DESC LIMIT 1`
    ).first();
    if (!snapshot) return Response.json({ status: "empty", complete: false, positions: [], message: "No portfolio statement has been imported." });
    const valuation = await env.TRADING_DB.prepare(
      `SELECT valuation_id, import_id, valuation_date, calculated_at, total_market_value,
              valued_position_count, unresolved_position_count, completeness_status, price_source
         FROM portfolio_valuations
        WHERE import_id = (SELECT import_id FROM portfolio_imports ORDER BY imported_at DESC LIMIT 1)
        ORDER BY valuation_date DESC, calculated_at DESC LIMIT 1`
    ).first();
    const result = await env.TRADING_DB.prepare(
      `SELECT p.position_id, p.isin, p.symbol, p.instrument_name, p.quantity, p.average_cost,
              p.closing_price, p.market_value, p.valuation_status, p.asset_class, p.sector, p.owner_classification,
              (SELECT c.average_cost
                 FROM portfolio_cost_basis_observations c
                 JOIN portfolio_source_artifacts a ON a.artifact_id = c.artifact_id
                WHERE c.snapshot_id = p.snapshot_id AND c.position_id = p.position_id
                ORDER BY a.ingested_at DESC, c.observation_id DESC LIMIT 1) AS imported_average_cost,
              (SELECT c.estimated_invested_value
                 FROM portfolio_cost_basis_observations c
                 JOIN portfolio_source_artifacts a ON a.artifact_id = c.artifact_id
                WHERE c.snapshot_id = p.snapshot_id AND c.position_id = p.position_id
                ORDER BY a.ingested_at DESC, c.observation_id DESC LIMIT 1) AS imported_invested_value,
              (SELECT c.confidence
                 FROM portfolio_cost_basis_observations c
                 JOIN portfolio_source_artifacts a ON a.artifact_id = c.artifact_id
                WHERE c.snapshot_id = p.snapshot_id AND c.position_id = p.position_id
                ORDER BY a.ingested_at DESC, c.observation_id DESC LIMIT 1) AS cost_basis_confidence,
              (SELECT c.provenance
                 FROM portfolio_cost_basis_observations c
                 JOIN portfolio_source_artifacts a ON a.artifact_id = c.artifact_id
                WHERE c.snapshot_id = p.snapshot_id AND c.position_id = p.position_id
                ORDER BY a.ingested_at DESC, c.observation_id DESC LIMIT 1) AS cost_basis_provenance
         FROM portfolio_positions p
        WHERE p.snapshot_id = ?
        ORDER BY COALESCE(p.symbol, p.isin)`
    ).bind(snapshot.snapshot_id).all();
    const valuationLines = valuation
      ? await env.TRADING_DB.prepare(
          `SELECT position_id, isin, quantity, close_price, price_date, market_value, status
             FROM portfolio_valuation_lines WHERE valuation_id = ?`
        ).bind(valuation.valuation_id).all()
      : { results: [] };
    const valuationByPosition = new Map((valuationLines.results || []).map((line) => [line.position_id, line]));
    const positions = (result.results || []).map((row) => {
      const averageCost = row.imported_average_cost ?? row.average_cost ?? null;
      const investedValue = row.imported_invested_value ??
        (averageCost == null ? null : Number(row.quantity) * Number(averageCost));
      const eodLine = valuationByPosition.get(row.position_id);
      const closePrice = valuation
        ? (eodLine?.close_price == null ? null : Number(eodLine.close_price))
        : (row.closing_price == null ? null : Number(row.closing_price));
      const marketValue = valuation
        ? (eodLine?.market_value == null ? null : Number(eodLine.market_value))
        : (row.market_value == null ? null : Number(row.market_value));
      const pnl = investedValue == null || marketValue == null ? null : marketValue - Number(investedValue);
      const pnlPercent = pnl == null || Number(investedValue) === 0 ? null : pnl / Number(investedValue) * 100;
      return {
        id: row.position_id, isin: row.isin, symbol: row.symbol, instrumentName: row.instrument_name,
        quantity: row.quantity, averageCost, investedValue,
        closePrice, marketValue, pnl, pnlPercent,
        priceDate: eodLine?.price_date || null,
        priceSource: valuation ? valuation.price_source : "statement_snapshot",
        costBasisConfidence: row.cost_basis_confidence || (row.average_cost == null ? null : "statement"),
        costBasisProvenance: row.cost_basis_provenance || (row.average_cost == null ? null : "statement"),
        valuationStatus: row.valuation_status, assetClass: row.asset_class,
        sector: row.sector, ownerClassification: row.owner_classification
      };
    });
    const costedPositions = positions.filter((position) => position.investedValue != null && position.marketValue != null);
    const investedValue = costedPositions.length
      ? costedPositions.reduce((sum, position) => sum + Number(position.investedValue), 0) : null;
    const marketValueWithCostBasis = costedPositions.length
      ? costedPositions.reduce((sum, position) => sum + Number(position.marketValue), 0) : null;
    const pnl = investedValue == null ? null : marketValueWithCostBasis - investedValue;
    return Response.json({
      status: snapshot.completeness_status,
      complete: snapshot.completeness_status === "complete" && snapshot.exception_count === 0,
      snapshot: { id: snapshot.snapshot_id, valuationDate: snapshot.valuation_date,
        capturedAt: snapshot.captured_at, equityValue: snapshot.total_equity_value,
        exceptionCount: snapshot.exception_count, source: snapshot.source },
      valuation: valuation ? {
        id: valuation.valuation_id, date: valuation.valuation_date, calculatedAt: valuation.calculated_at,
        totalMarketValue: valuation.total_market_value,
        valuedPositionCount: Number(valuation.valued_position_count),
        unresolvedPositionCount: Number(valuation.unresolved_position_count),
        status: valuation.completeness_status, source: valuation.price_source
      } : null,
      costBasis: {
        matchedPositions: costedPositions.length,
        coveragePercent: positions.length ? costedPositions.length / positions.length * 100 : 0,
        investedValue,
        marketValue: marketValueWithCostBasis,
        pnl,
        pnlPercent: investedValue == null || investedValue === 0 ? null : pnl / investedValue * 100,
        confidence: costedPositions.length === 0 ? null :
          (costedPositions.some((position) => position.costBasisConfidence === "unverified") ? "unverified" : "statement")
      },
      positionCount: positions.length, positions
    });
  } catch (error) {
    console.error("Portfolio summary read failed", { type: error?.name || "Error" });
    return Response.json({ status: "unavailable", complete: false, message: "Portfolio data could not be read." }, { status: 503 });
  }
}
