import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "../functions/api/portfolio/summary.js";

function makeDb(snapshot, rows = []) {
  return {
    prepare(sql) {
      return {
        sql,
        bind(value) { this.value = value; return this; },
        async first() { return this.sql.includes("FROM portfolio_valuations") ? null : snapshot; },
        async all() { return { results: rows }; }
      };
    }
  };
}

test("portfolio summary requires authenticated Access identity", async () => {
  const response = await onRequestGet({ env: { TRADING_DB: makeDb(null) } });
  assert.equal(response.status, 401);
});

test("portfolio summary reports empty state without inventing holdings", async () => {
  const response = await onRequestGet({
    env: { TRADING_DB: makeDb(null) }, data: { identity: { email: "owner@example.test" } }
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, "empty");
  assert.deepEqual(body.positions, []);
});

test("portfolio summary returns stored holdings and completeness metadata", async () => {
  const snapshot = {
    snapshot_id: "s1", valuation_date: "2026-12-18", captured_at: "2026-12-18T10:00:00Z",
    total_equity_value: 1000, completeness_status: "complete", exception_count: 0, source: "hdfc_sky"
  };
  const rows = [{
    position_id: "p1", isin: "INE263A01024", symbol: "BEL", instrument_name: "BHARAT ELECTRONICS", quantity: 2,
    average_cost: null, closing_price: 500, market_value: 1000,
    valuation_status: "valued", asset_class: "unclassified", sector: null,
    owner_classification: "unclassified"
  }];
  const response = await onRequestGet({
    env: { TRADING_DB: makeDb(snapshot, rows) }, data: { identity: { email: "owner@example.test" } }
  });
  const body = await response.json();
  assert.equal(body.complete, true);
  assert.equal(body.positionCount, 1);
  assert.equal(body.positions[0].isin, "INE263A01024");
  assert.equal(body.positions[0].instrumentName, "BHARAT ELECTRONICS");
  assert.equal(body.positions[0].marketValue, 1000);
});

function portfolioSnapshot(overrides = {}) {
  return {
    snapshot_id: "s1", valuation_date: "2026-12-23", captured_at: "2026-12-23T10:00:00Z",
    total_equity_value: 3000, completeness_status: "complete", exception_count: 0, source: "hdfc_sky",
    ...overrides
  };
}

function position(overrides = {}) {
  return {
    position_id: "p1", isin: "INE263A01024", symbol: "BEL", instrument_name: "BHARAT ELECTRONICS",
    quantity: 2, average_cost: null, imported_average_cost: null, imported_invested_value: null,
    cost_basis_confidence: null, cost_basis_provenance: null,
    closing_price: 600, market_value: 1200, valuation_status: "valued",
    asset_class: "equity", sector: "Industrials", owner_classification: "core",
    ...overrides
  };
}

async function readSummary(snapshot, rows) {
  const response = await onRequestGet({
    env: { TRADING_DB: makeDb(snapshot, rows) },
    data: { identity: { email: "owner@example.test" } }
  });
  return { response, body: await response.json() };
}

test("portfolio summary calculates imported cost basis and P&L without rounding source values", async () => {
  const { response, body } = await readSummary(portfolioSnapshot(), [
    position({ imported_average_cost: 500, imported_invested_value: 1000,
      cost_basis_confidence: "unverified", cost_basis_provenance: "provider_ai_analysis" })
  ]);
  assert.equal(response.status, 200);
  assert.equal(body.costBasis.matchedPositions, 1);
  assert.equal(body.costBasis.coveragePercent, 100);
  assert.equal(body.costBasis.investedValue, 1000);
  assert.equal(body.costBasis.marketValue, 1200);
  assert.equal(body.costBasis.pnl, 200);
  assert.equal(body.costBasis.pnlPercent, 20);
  assert.equal(body.costBasis.confidence, "unverified");
  assert.equal(body.positions[0].averageCost, 500);
  assert.equal(body.positions[0].costBasisProvenance, "provider_ai_analysis");
});

test("portfolio summary uses statement cost basis when no imported observation exists", async () => {
  const { body } = await readSummary(portfolioSnapshot(), [
    position({ average_cost: 450 })
  ]);
  assert.equal(body.positions[0].averageCost, 450);
  assert.equal(body.positions[0].investedValue, 900);
  assert.equal(body.positions[0].pnl, 300);
  assert.equal(body.positions[0].costBasisConfidence, "statement");
  assert.equal(body.costBasis.confidence, "statement");
});

test("portfolio summary does not claim statement confidence when cost basis is absent", async () => {
  const { body } = await readSummary(portfolioSnapshot(), [position()]);
  assert.equal(body.costBasis.matchedPositions, 0);
  assert.equal(body.costBasis.investedValue, null);
  assert.equal(body.costBasis.pnl, null);
  assert.equal(body.costBasis.confidence, null);
  assert.equal(body.positions[0].pnl, null);
});

test("portfolio summary excludes positions with missing market value from P&L coverage", async () => {
  const { body } = await readSummary(portfolioSnapshot(), [
    position({ imported_average_cost: 500, imported_invested_value: 1000,
      cost_basis_confidence: "unverified", market_value: null, closing_price: null }),
    position({ position_id: "p2", isin: "INE020B01018", symbol: "RECLTD",
      imported_average_cost: 200, imported_invested_value: 400,
      cost_basis_confidence: "unverified", market_value: 500 })
  ]);
  assert.equal(body.positionCount, 2);
  assert.equal(body.costBasis.matchedPositions, 1);
  assert.equal(body.costBasis.coveragePercent, 50);
  assert.equal(body.costBasis.investedValue, 400);
  assert.equal(body.costBasis.marketValue, 500);
  assert.equal(body.costBasis.pnl, 100);
});

test("portfolio summary preserves incomplete snapshot and exception count", async () => {
  const { body } = await readSummary(portfolioSnapshot({
    completeness_status: "incomplete", exception_count: 2
  }), [position({ market_value: null })]);
  assert.equal(body.complete, false);
  assert.equal(body.status, "incomplete");
  assert.equal(body.snapshot.exceptionCount, 2);
});


function makeValuationDb(snapshot, rows, valuation, lines) {
  return {
    prepare(sql) {
      return {
        sql,
        bind(value) { this.value = value; return this; },
        async first() {
          return sql.includes("FROM portfolio_valuations") ? valuation : snapshot;
        },
        async all() {
          return sql.includes("FROM portfolio_valuation_lines") ? { results: lines } : { results: rows };
        }
      };
    }
  };
}

test("portfolio summary uses latest persisted EOD valuation instead of statement snapshot prices", async () => {
  const snapshot = portfolioSnapshot({ total_equity_value: 999 });
  const rows = [position({ closing_price: 500, market_value: 1000,
    imported_average_cost: 400, imported_invested_value: 800, cost_basis_confidence: "unverified" })];
  const valuation = {
    valuation_id: "v1", import_id: "i1", valuation_date: "2026-12-23",
    calculated_at: "2026-12-23T12:00:00Z", total_market_value: 1200,
    valued_position_count: 1, unresolved_position_count: 0,
    completeness_status: "complete", price_source: "nse_udiff_final_bhavcopy"
  };
  const lines = [{ position_id: "p1", isin: "INE263A01024", quantity: 2,
    close_price: 600, price_date: "2026-12-23", market_value: 1200, status: "valued" }];
  const response = await onRequestGet({
    env: { TRADING_DB: makeValuationDb(snapshot, rows, valuation, lines) },
    data: { identity: { email: "owner@example.test" } }
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.valuation.totalMarketValue, 1200);
  assert.equal(body.valuation.source, "nse_udiff_final_bhavcopy");
  assert.equal(body.positions[0].closePrice, 600);
  assert.equal(body.positions[0].marketValue, 1200);
  assert.equal(body.positions[0].pnl, 400);
  assert.equal(body.positions[0].priceDate, "2026-12-23");
  assert.equal(body.costBasis.confidence, "unverified");
});

test("portfolio summary does not fall back to stale statement prices when an EOD valuation line is missing", async () => {
  const valuation = {
    valuation_id: "v2", import_id: "i1", valuation_date: "2026-12-23",
    calculated_at: "2026-12-23T12:00:00Z", total_market_value: null,
    valued_position_count: 0, unresolved_position_count: 1,
    completeness_status: "incomplete", price_source: "nse_udiff_final_bhavcopy"
  };
  const response = await onRequestGet({
    env: { TRADING_DB: makeValuationDb(portfolioSnapshot(), [position()], valuation, []) },
    data: { identity: { email: "owner@example.test" } }
  });
  const body = await response.json();
  assert.equal(body.valuation.status, "incomplete");
  assert.equal(body.positions[0].closePrice, null);
  assert.equal(body.positions[0].marketValue, null);
  assert.equal(body.positions[0].pnl, null);
});


test("portfolio summary reports partial sector coverage without treating unknown exposure as zero", async () => {
  const { body } = await readSummary(portfolioSnapshot(), [
    position({ market_value: 1200, sector: "Industrials", sector_classification_version: "NSE-2026.1" }),
    position({ position_id: "p2", isin: "INE020B01018", symbol: "RECLTD",
      market_value: 800, sector: null, sector_classification_version: null })
  ]);
  assert.equal(body.portfolioAnalytics.sectorClassification.status, "partial");
  assert.equal(body.portfolioAnalytics.sectorClassification.classifiedPositionCount, 1);
  assert.equal(body.portfolioAnalytics.sectorClassification.unclassifiedPositionCount, 1);
  assert.equal(body.portfolioAnalytics.sectorClassification.classifiedMarketValue, 1200);
  assert.equal(body.portfolioAnalytics.sectorClassification.unclassifiedMarketValue, 800);
  assert.equal(body.portfolioAnalytics.sectorClassification.valuedMarketValue, 2000);
  assert.equal(body.portfolioAnalytics.sectorClassification.coveragePercent, 60);
  assert.equal(body.portfolioAnalytics.sectorExposure.find((item) => item.sector === "Unclassified").marketValue, 800);
  assert.equal(body.portfolioAnalytics.sectorExposure.find((item) => item.sector === "Unclassified").percentage, null);
});

test("portfolio summary reports all sector exposure as unknown when no versioned classifications exist", async () => {
  const { body } = await readSummary(portfolioSnapshot(), [
    position({ market_value: 1200, sector: "Industrials", sector_classification_version: null })
  ]);
  assert.equal(body.portfolioAnalytics.sectorClassification.status, "unclassified");
  assert.equal(body.portfolioAnalytics.sectorClassification.coveragePercent, 0);
  assert.equal(body.portfolioAnalytics.sectorClassification.unclassifiedMarketValue, 1200);
  assert.deepEqual(body.portfolioAnalytics.sectorExposure, [{
    sector: "Unclassified", marketValue: 1200, percentage: null, positionCount: 1
  }]);
});

test("portfolio summary preserves mixed cost-basis confidence instead of labelling it statement", async () => {
  const { body } = await readSummary(portfolioSnapshot(), [
    position({ imported_average_cost: 500, imported_invested_value: 1000,
      cost_basis_confidence: "unverified", cost_basis_provenance: "provider_ai_analysis" }),
    position({ position_id: "p2", isin: "INE020B01018", symbol: "RECLTD",
      imported_average_cost: 200, imported_invested_value: 400,
      cost_basis_confidence: "high", cost_basis_provenance: "official_provider" })
  ]);
  assert.equal(body.costBasis.confidence, "mixed");
  assert.equal(body.costBasis.provenance, "mixed");
  assert.equal(body.costBasis.confidenceCounts.unverified, 1);
  assert.equal(body.costBasis.confidenceCounts.high, 1);
});

test("portfolio summary exposes cost-basis artifact provenance metadata", async () => {
  const { body } = await readSummary(portfolioSnapshot(), [
    position({ imported_average_cost: 500, imported_invested_value: 1000,
      cost_basis_confidence: "unverified", cost_basis_provenance: "provider_ai_analysis",
      cost_basis_source_type: "ai_analysis_csv", cost_basis_source_filename: "analysis.csv",
      cost_basis_source_sha256: "a".repeat(64), cost_basis_observed_at: "2026-12-23T10:00:00Z",
      cost_basis_ingested_at: "2026-12-23T11:00:00Z" })
  ]);
  assert.equal(body.positions[0].costBasisSource.type, "ai_analysis_csv");
  assert.equal(body.positions[0].costBasisSource.filename, "analysis.csv");
  assert.equal(body.positions[0].costBasisSource.sha256, "a".repeat(64));
  assert.equal(body.positions[0].costBasisSource.observedAt, "2026-12-23T10:00:00Z");
});

test("portfolio summary exposes review state without promoting AI cost-basis confidence", async () => {
  const { response, body } = await readSummary(portfolioSnapshot(), [
    position({
      imported_average_cost: 500, imported_invested_value: 1000,
      cost_basis_confidence: "unverified", cost_basis_provenance: "provider_ai_analysis",
      cost_basis_observation_id: "obs-1", cost_basis_review_status: "accepted_as_reported",
      cost_basis_review_reviewer: "owner@example.test", cost_basis_reviewed_at: "2026-12-25T08:00:00.000Z",
      cost_basis_review_evidence_type: "owner_attestation",
      cost_basis_review_evidence_reference: "Owner reviewed transaction records",
      cost_basis_review_note: "Awaiting broker statement match"
    })
  ]);
  assert.equal(response.status, 200);
  assert.equal(body.positions[0].costBasisConfidence, "owner_confirmed");
  assert.equal(body.positions[0].costBasisReview.status, "accepted_as_reported");
  assert.equal(body.positions[0].costBasisReview.reviewer, "owner@example.test");
  assert.equal(body.positions[0].costBasisReview.evidenceType, "owner_attestation");
});


test("portfolio summary includes all three unclassified holdings in a calculated sector bucket", async () => {
  const { body } = await readSummary(portfolioSnapshot(), [
    position({ market_value: 1200, sector: null, sector_classification_version: null }),
    position({ position_id: "p2", isin: "INE020B01018", symbol: "RECLTD",
      market_value: 800, sector: null, sector_classification_version: null }),
    position({ position_id: "p3", isin: "INE075A01022", symbol: "ZOMATO",
      market_value: 500, sector: null, sector_classification_version: null })
  ]);
  const unclassified = body.portfolioAnalytics.sectorExposure.find((item) => item.sector === "Unclassified");
  assert.equal(unclassified.positionCount, 3);
  assert.equal(unclassified.marketValue, 2500);
  assert.equal(unclassified.percentage, null);
  assert.equal(body.portfolioAnalytics.sectorClassification.unclassifiedMarketValue, 2500);
  assert.equal(body.portfolioAnalytics.sectorClassification.unclassifiedPositionCount, 3);
  assert.equal(body.portfolioAnalytics.sectorClassification.coveragePercent, 0);
});


function makeLedgerValuationDb({snapshot,rows,valuation,lines,opening,transactions=[],ledgerInstruments=[]}) {
  return {
    prepare(sql) {
      return {
        sql, values:[],
        bind(...values) { this.values=values; return this; },
        async first() {
          if (sql.includes("FROM portfolio_valuations")) return valuation;
          if (sql.includes("FROM portfolio_opening_balances")) return opening;
          return snapshot;
        },
        async all() {
          if (sql.includes("FROM portfolio_valuation_lines")) return {results:lines};
          if (sql.includes("FROM portfolio_instruments i")) return {results:ledgerInstruments};
          if (sql.includes("FROM portfolio_transactions")) return {results:transactions.filter((tx) => tx.instrument_id === this.values[0])};
          return {results:rows};
        }
      };
    }
  };
}

test("Investment Desk derives quantity, weighted average cost, realised and unrealised P&L from opening ledger",async()=>{
 const snapshot=portfolioSnapshot();
 const valuation={valuation_id:"v-ledger",import_id:"i1",valuation_date:"2026-12-23",
  calculated_at:"2026-12-23T12:00:00Z",total_market_value:12000,valued_position_count:1,
  unresolved_position_count:0,completeness_status:"complete",price_source:"nse_udiff_final_bhavcopy"};
 const rows=[position({instrument_id:"instrument-1",quantity:20,imported_average_cost:100,
  imported_invested_value:2000,cost_basis_confidence:"unverified",
  cost_basis_provenance:"provider_ai_analysis"})];
 const lines=[{position_id:"p1",isin:"INE263A01024",quantity:20,close_price:600,
  price_date:"2026-12-23",market_value:12000,status:"valued"}];
 const opening={as_of_date:"2026-12-23",quantity:20,average_cost:100,
  cost_basis_provenance:"provider_ai_analysis",cost_basis_confidence:"unverified"};
 const transactions=[
  {transaction_id:"buy-1",instrument_id:"instrument-1",trade_timestamp:"2026-12-24T06:30:00.000Z",side:"buy",quantity:10,unit_price:130,charges:30},
  {transaction_id:"sell-1",instrument_id:"instrument-1",trade_timestamp:"2026-12-25T06:30:00.000Z",side:"sell",quantity:5,unit_price:120,charges:10}
 ];
 const db=makeLedgerValuationDb({snapshot,rows,valuation,lines,opening,transactions});
 const response=await onRequestGet({env:{TRADING_DB:db},data:{identity:{email:"owner@example.test"}}});
 const body=await response.json();
 assert.equal(response.status,200);
 assert.equal(body.positions[0].quantity,25);
 assert.equal(body.positions[0].averageCost,111);
 assert.equal(body.positions[0].investedValue,2775);
 assert.equal(body.positions[0].marketValue,15000);
 assert.equal(body.positions[0].pnl,12225);
 assert.equal(body.positions[0].realisedPnl,35);
 assert.equal(body.positions[0].costBasisConfidence,"unverified");
 assert.equal(body.costBasis.investedValue,2775);
 assert.equal(body.costBasis.marketValue,15000);
 assert.equal(body.costBasis.pnl,12225);
 assert.equal(body.costBasis.realisedPnl,35);
 assert.equal(body.valuation.totalMarketValue,15000);
 assert.equal(body.valuation.storedSnapshotMarketValue,12000);
 assert.equal(body.portfolioAnalytics.totalMarketValue,15000);
});

test("Investment Desk includes post-opening instruments and fails closed without their EOD price",async()=>{
 const snapshot=portfolioSnapshot();
 const valuation={valuation_id:"v-new",import_id:"i1",valuation_date:"2026-12-23",
  calculated_at:"2026-12-23T12:00:00Z",total_market_value:1200,valued_position_count:1,
  unresolved_position_count:0,completeness_status:"complete",price_source:"nse_udiff_final_bhavcopy"};
 const rows=[position({instrument_id:"instrument-1",market_value:1200,closing_price:600})];
 const lines=[{position_id:"p1",isin:"INE263A01024",quantity:2,close_price:600,
  price_date:"2026-12-23",market_value:1200,status:"valued"}];
 const extra=[{instrument_id:"instrument-2",isin:"INE020B01018",symbol:"RECLTD",
  instrument_name:"REC LIMITED",asset_class:"equity",classification_status:"unclassified",sector:null}];
 const transactions=[{transaction_id:"buy-new",instrument_id:"instrument-2",trade_timestamp:"2026-12-24T06:30:00.000Z",
  side:"buy",quantity:5,unit_price:50,charges:0}];
 const db=makeLedgerValuationDb({snapshot,rows,valuation,lines,opening:null,transactions,ledgerInstruments:extra});
 const response=await onRequestGet({env:{TRADING_DB:db},data:{identity:{email:"owner@example.test"}}});
 const body=await response.json();
 assert.equal(response.status,200);
 assert.equal(body.positionCount,2);
 const newPosition=body.positions.find(p=>p.instrumentId==="instrument-2");
 assert.equal(newPosition.quantity,5);
 assert.equal(newPosition.marketValue,null);
 assert.equal(newPosition.valuationStatus,"unvalued_ledger_position");
 assert.equal(body.portfolioAnalytics.status,"incomplete");
 assert.equal(body.portfolioAnalytics.totalMarketValue,null);
});


test("Investment Desk retains fully closed post-opening ledger positions for realised P&L",async()=>{
 const snapshot=portfolioSnapshot();
 const valuation={valuation_id:"v-closed",import_id:"i1",valuation_date:"2026-12-23",
  calculated_at:"2026-12-23T12:00:00Z",total_market_value:1200,valued_position_count:1,
  unresolved_position_count:0,completeness_status:"complete",price_source:"nse_udiff_final_bhavcopy"};
 const rows=[position({instrument_id:"instrument-1",market_value:1200,closing_price:600})];
 const lines=[{position_id:"p1",isin:"INE263A01024",quantity:2,close_price:600,
  price_date:"2026-12-23",market_value:1200,status:"valued"}];
 const extra=[{instrument_id:"instrument-2",isin:"INE020B01018",symbol:"RECLTD",
  instrument_name:"REC LIMITED",asset_class:"equity",classification_status:"unclassified",sector:null}];
 const transactions=[
  {transaction_id:"buy-closed",instrument_id:"instrument-2",trade_timestamp:"2026-12-24T06:30:00.000Z",side:"buy",quantity:5,unit_price:50,charges:0},
  {transaction_id:"sell-closed",instrument_id:"instrument-2",trade_timestamp:"2026-12-25T06:30:00.000Z",side:"sell",quantity:5,unit_price:60,charges:0}
 ];
 const db=makeLedgerValuationDb({snapshot,rows,valuation,lines,opening:null,transactions,ledgerInstruments:extra});
 const response=await onRequestGet({env:{TRADING_DB:db},data:{identity:{email:"owner@example.test"}}});
 const body=await response.json();
 assert.equal(response.status,200);
 const closed=body.positions.find(p=>p.instrumentId==="instrument-2");
 assert.equal(closed.quantity,0);
 assert.equal(closed.marketValue,0);
 assert.equal(closed.valuationStatus,"closed_ledger_position");
 assert.equal(closed.realisedPnl,50);
 assert.equal(body.costBasis.realisedPnl,50);
 assert.equal(body.costBasis.realisedPnlPositionCount,1);
 assert.equal(body.portfolioAnalytics.status,"complete");
});
