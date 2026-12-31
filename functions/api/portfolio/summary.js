import { replayLedger } from "./transactions.js";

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
      `SELECT p.position_id, i.instrument_id, p.isin, p.symbol, p.instrument_name, p.quantity, p.average_cost,
              p.closing_price, p.market_value, p.valuation_status, p.asset_class, p.sector, p.sector_classification_version, p.owner_classification,
              (SELECT c.observation_id
                 FROM portfolio_cost_basis_observations c
                 JOIN portfolio_source_artifacts a ON a.artifact_id = c.artifact_id
                WHERE c.snapshot_id = p.snapshot_id AND c.position_id = p.position_id
                ORDER BY a.ingested_at DESC, c.observation_id DESC LIMIT 1) AS cost_basis_observation_id,
              (SELECT r.review_status FROM portfolio_cost_basis_reviews r
                WHERE r.observation_id = (SELECT c.observation_id FROM portfolio_cost_basis_observations c
                  JOIN portfolio_source_artifacts a ON a.artifact_id = c.artifact_id
                  WHERE c.snapshot_id = p.snapshot_id AND c.position_id = p.position_id
                  ORDER BY a.ingested_at DESC, c.observation_id DESC LIMIT 1)
                ORDER BY r.reviewed_at DESC, r.review_id DESC LIMIT 1) AS cost_basis_review_status,
              (SELECT r.reviewer FROM portfolio_cost_basis_reviews r
                WHERE r.observation_id = (SELECT c.observation_id FROM portfolio_cost_basis_observations c
                  JOIN portfolio_source_artifacts a ON a.artifact_id = c.artifact_id
                  WHERE c.snapshot_id = p.snapshot_id AND c.position_id = p.position_id
                  ORDER BY a.ingested_at DESC, c.observation_id DESC LIMIT 1)
                ORDER BY r.reviewed_at DESC, r.review_id DESC LIMIT 1) AS cost_basis_review_reviewer,
              (SELECT r.reviewed_at FROM portfolio_cost_basis_reviews r
                WHERE r.observation_id = (SELECT c.observation_id FROM portfolio_cost_basis_observations c
                  JOIN portfolio_source_artifacts a ON a.artifact_id = c.artifact_id
                  WHERE c.snapshot_id = p.snapshot_id AND c.position_id = p.position_id
                  ORDER BY a.ingested_at DESC, c.observation_id DESC LIMIT 1)
                ORDER BY r.reviewed_at DESC, r.review_id DESC LIMIT 1) AS cost_basis_reviewed_at,
              (SELECT r.evidence_type FROM portfolio_cost_basis_reviews r
                WHERE r.observation_id = (SELECT c.observation_id FROM portfolio_cost_basis_observations c
                  JOIN portfolio_source_artifacts a ON a.artifact_id = c.artifact_id
                  WHERE c.snapshot_id = p.snapshot_id AND c.position_id = p.position_id
                  ORDER BY a.ingested_at DESC, c.observation_id DESC LIMIT 1)
                ORDER BY r.reviewed_at DESC, r.review_id DESC LIMIT 1) AS cost_basis_review_evidence_type,
              (SELECT r.evidence_reference FROM portfolio_cost_basis_reviews r
                WHERE r.observation_id = (SELECT c.observation_id FROM portfolio_cost_basis_observations c
                  JOIN portfolio_source_artifacts a ON a.artifact_id = c.artifact_id
                  WHERE c.snapshot_id = p.snapshot_id AND c.position_id = p.position_id
                  ORDER BY a.ingested_at DESC, c.observation_id DESC LIMIT 1)
                ORDER BY r.reviewed_at DESC, r.review_id DESC LIMIT 1) AS cost_basis_review_evidence_reference,
              (SELECT r.note FROM portfolio_cost_basis_reviews r
                WHERE r.observation_id = (SELECT c.observation_id FROM portfolio_cost_basis_observations c
                  JOIN portfolio_source_artifacts a ON a.artifact_id = c.artifact_id
                  WHERE c.snapshot_id = p.snapshot_id AND c.position_id = p.position_id
                  ORDER BY a.ingested_at DESC, c.observation_id DESC LIMIT 1)
                ORDER BY r.reviewed_at DESC, r.review_id DESC LIMIT 1) AS cost_basis_review_note,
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
                ORDER BY a.ingested_at DESC, c.observation_id DESC LIMIT 1) AS cost_basis_provenance,
              (SELECT c.observed_at
                 FROM portfolio_cost_basis_observations c
                 JOIN portfolio_source_artifacts a ON a.artifact_id = c.artifact_id
                WHERE c.snapshot_id = p.snapshot_id AND c.position_id = p.position_id
                ORDER BY a.ingested_at DESC, c.observation_id DESC LIMIT 1) AS cost_basis_observed_at,
              (SELECT a.source_type
                 FROM portfolio_cost_basis_observations c
                 JOIN portfolio_source_artifacts a ON a.artifact_id = c.artifact_id
                WHERE c.snapshot_id = p.snapshot_id AND c.position_id = p.position_id
                ORDER BY a.ingested_at DESC, c.observation_id DESC LIMIT 1) AS cost_basis_source_type,
              (SELECT a.source_filename
                 FROM portfolio_cost_basis_observations c
                 JOIN portfolio_source_artifacts a ON a.artifact_id = c.artifact_id
                WHERE c.snapshot_id = p.snapshot_id AND c.position_id = p.position_id
                ORDER BY a.ingested_at DESC, c.observation_id DESC LIMIT 1) AS cost_basis_source_filename,
              (SELECT a.source_sha256
                 FROM portfolio_cost_basis_observations c
                 JOIN portfolio_source_artifacts a ON a.artifact_id = c.artifact_id
                WHERE c.snapshot_id = p.snapshot_id AND c.position_id = p.position_id
                ORDER BY a.ingested_at DESC, c.observation_id DESC LIMIT 1) AS cost_basis_source_sha256,
              (SELECT a.ingested_at
                 FROM portfolio_cost_basis_observations c
                 JOIN portfolio_source_artifacts a ON a.artifact_id = c.artifact_id
                WHERE c.snapshot_id = p.snapshot_id AND c.position_id = p.position_id
                ORDER BY a.ingested_at DESC, c.observation_id DESC LIMIT 1) AS cost_basis_ingested_at
         FROM portfolio_positions p
         LEFT JOIN portfolio_instruments i ON i.isin = p.isin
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
    const positions = [];
    for (const row of result.results || []) {
      const ledger = row.instrument_id ? await replayLedger(env.TRADING_DB, row.instrument_id) : null;
      const ledgerActive = Boolean(ledger && (ledger.openingBalance || ledger.transactionCount > 0));
      const quantity = ledgerActive ? Number(ledger.quantity) : Number(row.quantity);
      // Opening ledger balances intentionally retain unknown cost basis in their
      // append-only rows. An owner-accepted cost-basis observation is the verified
      // source of truth and must remain available when the ledger opening row is null.
      const averageCost = ledgerActive
        ? (ledger.averageCost ?? row.imported_average_cost ?? row.average_cost ?? null)
        : (row.imported_average_cost ?? row.average_cost ?? null);
      const investedValue = ledgerActive
        ? (ledger.investedValue ?? row.imported_invested_value ??
          (averageCost == null ? null : quantity * Number(averageCost)))
        : (row.imported_invested_value ?? (averageCost == null ? null : quantity * Number(averageCost)));
      const eodLine = valuationByPosition.get(row.position_id);
      const closePrice = valuation
        ? (eodLine?.close_price == null ? null : Number(eodLine.close_price))
        : (row.closing_price == null ? null : Number(row.closing_price));
      const marketValue = ledgerActive
        ? (closePrice == null ? null : closePrice * quantity)
        : (valuation
          ? (eodLine?.market_value == null ? null : Number(eodLine.market_value))
          : (row.market_value == null ? null : Number(row.market_value)));
      const pnl = investedValue == null || marketValue == null ? null : marketValue - Number(investedValue);
      const pnlPercent = pnl == null || Number(investedValue) === 0 ? null : pnl / Number(investedValue) * 100;
      const position = {
        id: row.position_id, instrumentId: row.instrument_id || null, isin: row.isin, symbol: row.symbol, instrumentName: row.instrument_name,
        quantity, averageCost, investedValue,
        closePrice, marketValue, pnl, pnlPercent,
        realisedPnl: ledgerActive ? ledger.realisedPnl : null,
        ledgerTransactionCount: ledgerActive ? ledger.transactionCount : 0,
        ledgerOpeningBalance: ledgerActive ? ledger.openingBalance : null,
        priceDate: eodLine?.price_date || null,
        priceSource: valuation ? valuation.price_source : "statement_snapshot",
        costBasisConfidence: row.cost_basis_review_status === "accepted_as_reported"
          ? "owner_confirmed"
          : (ledgerActive && ledger.openingBalance
            ? ledger.openingBalance.costBasisConfidence
            : (row.cost_basis_confidence || (row.average_cost == null ? null : "statement"))),
        costBasisReview: row.cost_basis_observation_id ? {
          status: row.cost_basis_review_status || "unreviewed",
          reviewer: row.cost_basis_review_reviewer || null,
          reviewedAt: row.cost_basis_reviewed_at || null,
          evidenceType: row.cost_basis_review_evidence_type || null,
          evidenceReference: row.cost_basis_review_evidence_reference || null,
          note: row.cost_basis_review_note || null
        } : null,
        costBasisProvenance: row.cost_basis_review_status === "accepted_as_reported"
          ? "owner_attested_ai_retrieval"
          : (ledgerActive && ledger.openingBalance
            ? ledger.openingBalance.costBasisProvenance
            : (row.cost_basis_provenance || (row.average_cost == null ? null : "statement"))),
        costBasisSource: row.cost_basis_source_type ? {
          type: row.cost_basis_source_type, filename: row.cost_basis_source_filename,
          sha256: row.cost_basis_source_sha256, observedAt: row.cost_basis_observed_at,
          ingestedAt: row.cost_basis_ingested_at
        } : null,
        valuationStatus: row.valuation_status, assetClass: row.asset_class,
        sector: row.sector, sectorClassificationVersion: row.sector_classification_version, ownerClassification: row.owner_classification
      };
      positions.push(position);
    }
    // Include positions created after the opening snapshot. They remain visible
    // but make the portfolio valuation incomplete until a matching EOD price exists.
    const ledgerInstruments = await env.TRADING_DB.prepare(
      `SELECT i.instrument_id, i.isin, i.symbol, i.instrument_name, i.asset_class,
              i.classification_status, c.provider_sector AS sector
         FROM portfolio_instruments i
         LEFT JOIN portfolio_classification_observations c ON c.classification_observation_id = (
           SELECT c2.classification_observation_id FROM portfolio_classification_observations c2
            WHERE c2.instrument_id = i.instrument_id ORDER BY c2.retrieved_at DESC LIMIT 1)
        WHERE i.instrument_id IN (
          SELECT instrument_id FROM portfolio_opening_balances
          UNION SELECT instrument_id FROM portfolio_transactions
        )`
    ).all();
    const includedInstrumentIds = new Set(positions.map((position) => position.instrumentId).filter(Boolean));
    for (const instrument of ledgerInstruments.results || []) {
      if (!instrument.instrument_id || includedInstrumentIds.has(instrument.instrument_id)) continue;
      const ledger = await replayLedger(env.TRADING_DB, instrument.instrument_id);
      const closed = ledger.quantity <= 1e-8;
      if (closed && ledger.transactionCount === 0) continue;
      positions.push({
        id: null, instrumentId: instrument.instrument_id, isin: instrument.isin,
        symbol: instrument.symbol, instrumentName: instrument.instrument_name,
        quantity: ledger.quantity, averageCost: ledger.averageCost, investedValue: ledger.investedValue,
        closePrice: null, marketValue: closed ? 0 : null, pnl: null, pnlPercent: null,
        realisedPnl: ledger.realisedPnl, ledgerTransactionCount: ledger.transactionCount,
        ledgerOpeningBalance: ledger.openingBalance, priceDate: null, priceSource: null,
        costBasisConfidence: ledger.openingBalance?.costBasisConfidence || null,
        costBasisReview: null,
        costBasisProvenance: ledger.openingBalance?.costBasisProvenance || null,
        costBasisSource: null, valuationStatus: closed ? "closed_ledger_position" : "unvalued_ledger_position",
        assetClass: instrument.asset_class, sector: instrument.sector,
        sectorClassificationVersion: null, ownerClassification: null
      });
    }
    const completeEod = Boolean(valuation && valuation.completeness_status === "complete" &&
      Number(valuation.unresolved_position_count) === 0 && positions.every((position) => position.marketValue != null));
    const currentMarkedMarketValue = positions.reduce((sum, position) => sum + Number(position.marketValue || 0), 0);
    const portfolioTotal = completeEod ? currentMarkedMarketValue : null;
    const allocationMap = new Map();
    for (const position of positions) {
      const amount = position.marketValue == null ? 0 : Number(position.marketValue);
      const key = position.assetClass || "unclassified";
      allocationMap.set(key, (allocationMap.get(key) || 0) + amount);
    }
    const assetAllocation = [...allocationMap.entries()].map(([assetClass, marketValue]) => ({
      assetClass, marketValue,
      percentage: portfolioTotal > 0 ? marketValue / portfolioTotal * 100 : null
    })).sort((a, b) => b.marketValue - a.marketValue);
    const sectorMap = new Map();
    for (const position of positions) {
      if (!position.sector || !position.marketValue || !position.sectorClassificationVersion) continue;
      sectorMap.set(position.sector, (sectorMap.get(position.sector) || 0) + Number(position.marketValue));
    }
    const valuedMarketValue = positions.reduce((sum, position) =>
      sum + (position.marketValue == null ? 0 : Number(position.marketValue)), 0);
    const classifiedSectorPositions = positions.filter((position) =>
      Boolean(position.sector && position.sectorClassificationVersion && position.marketValue != null));
    const classifiedSectorMarketValue = classifiedSectorPositions.reduce((sum, position) =>
      sum + Number(position.marketValue), 0);
    const unclassifiedSectorPositions = positions.filter((position) =>
      !(position.sector && position.sectorClassificationVersion));
    const unclassifiedSectorMarketValue = unclassifiedSectorPositions
      .reduce((sum, position) => sum + (position.marketValue == null ? 0 : Number(position.marketValue)), 0);
    const sectorExposure = [...sectorMap.entries()].map(([sector, marketValue]) => ({
      sector, marketValue, percentage: portfolioTotal > 0 ? marketValue / portfolioTotal * 100 : null
    }));
    if (unclassifiedSectorPositions.length) {
      sectorExposure.push({
        sector: "Unclassified", marketValue: unclassifiedSectorMarketValue,
        percentage: portfolioTotal > 0 ? unclassifiedSectorMarketValue / portfolioTotal * 100 : null,
        positionCount: unclassifiedSectorPositions.length
      });
    }
    sectorExposure.sort((a, b) => b.marketValue - a.marketValue);
    const sectorCoveragePercent = valuedMarketValue > 0
      ? classifiedSectorMarketValue / valuedMarketValue * 100 : 0;
    const sectorClassificationComplete = completeEod &&
      Math.abs(classifiedSectorMarketValue + unclassifiedSectorMarketValue - valuedMarketValue) < 0.01 &&
      unclassifiedSectorMarketValue < 0.01;
    const singleNameExposure = positions.filter((position) => position.marketValue != null)
      .map((position) => ({
        name: position.symbol || position.instrumentName || position.isin,
        isin: position.isin, marketValue: Number(position.marketValue),
        percentage: portfolioTotal > 0 ? Number(position.marketValue) / portfolioTotal * 100 : null
      })).sort((a, b) => b.marketValue - a.marketValue);
    const costedPositions = positions.filter((position) => Number(position.quantity) > 1e-8 && position.investedValue != null && position.marketValue != null);
    const investedValue = costedPositions.length
      ? costedPositions.reduce((sum, position) => sum + Number(position.investedValue), 0) : null;
    const marketValueWithCostBasis = costedPositions.length
      ? costedPositions.reduce((sum, position) => sum + Number(position.marketValue), 0) : null;
    const pnl = investedValue == null ? null : marketValueWithCostBasis - investedValue;
    const costBasisConfidenceValues = [...new Set(costedPositions.map((position) => position.costBasisConfidence).filter(Boolean))];
    const costBasisConfidence = costBasisConfidenceValues.length === 0 ? null
      : costBasisConfidenceValues.length > 1 ? "mixed" : costBasisConfidenceValues[0];
    const costBasisProvenanceValues = [...new Set(costedPositions.map((position) => position.costBasisProvenance).filter(Boolean))];
    return Response.json({
      status: snapshot.completeness_status,
      complete: snapshot.completeness_status === "complete" && snapshot.exception_count === 0,
      snapshot: { id: snapshot.snapshot_id, valuationDate: snapshot.valuation_date,
        capturedAt: snapshot.captured_at, equityValue: snapshot.total_equity_value,
        exceptionCount: snapshot.exception_count, source: snapshot.source },
      valuation: valuation ? {
        id: valuation.valuation_id, date: valuation.valuation_date, calculatedAt: valuation.calculated_at,
        totalMarketValue: portfolioTotal,
        storedSnapshotMarketValue: valuation.total_market_value,
        quantityBasis: "opening_balance_plus_transactions",
        valuedPositionCount: Number(valuation.valued_position_count),
        unresolvedPositionCount: Number(valuation.unresolved_position_count),
        status: valuation.completeness_status, source: valuation.price_source
      } : null,
      portfolioAnalytics: {
        status: completeEod ? "complete" : "incomplete",
        totalMarketValue: portfolioTotal,
        assetAllocation,
        sectorExposure,
        sectorClassification: {
          status: sectorClassificationComplete ? "complete" : (classifiedSectorMarketValue > 0 ? "partial" : "unclassified"),
          classifiedPositionCount: classifiedSectorPositions.length,
          unclassifiedPositionCount: unclassifiedSectorPositions.length,
          classifiedMarketValue: classifiedSectorMarketValue,
          unclassifiedMarketValue: unclassifiedSectorMarketValue,
          valuedMarketValue,
          coveragePercent: sectorCoveragePercent
        },
        singleNameExposure,
        unclassifiedPositionCount: positions.filter((position) => !position.assetClass || String(position.assetClass).toLowerCase() === "unclassified").length,
        sectorUnclassifiedPositionCount: unclassifiedSectorPositions.length,
        note: "Sector coverage includes only positions with a classification version. Unknown exposure remains visible and is never treated as zero. ETF constituent look-through is not included."
      },
      costBasis: {
        matchedPositions: costedPositions.length,
        coveragePercent: positions.length ? costedPositions.length / positions.length * 100 : 0,
        investedValue,
        marketValue: marketValueWithCostBasis,
        pnl,
        pnlPercent: investedValue == null || investedValue === 0 ? null : pnl / investedValue * 100,
        realisedPnl: positions.some((position) => position.realisedPnl != null)
          ? positions.reduce((sum, position) => sum + Number(position.realisedPnl || 0), 0) : null,
        realisedPnlPositionCount: positions.filter((position) => position.realisedPnl != null).length,
        realisedPnlUnknownPositionCount: positions.filter((position) => position.ledgerTransactionCount > 0 && position.realisedPnl == null).length,
        confidence: costBasisConfidence,
        provenance: costBasisProvenanceValues.length === 1 ? costBasisProvenanceValues[0]
          : (costBasisProvenanceValues.length > 1 ? "mixed" : null),
        confidenceCounts: costedPositions.reduce((counts, position) => {
          const key = position.costBasisConfidence || "unknown";
          counts[key] = (counts[key] || 0) + 1;
          return counts;
        }, {})
      },
      positionCount: positions.length, positions
    });
  } catch (error) {
    console.error("Portfolio summary read failed", { type: error?.name || "Error" });
    return Response.json({ status: "unavailable", complete: false, message: "Portfolio data could not be read." }, { status: 503 });
  }
}
