# VTR Trading Desk — Project Status

**Last updated:** 2026-12-23  
**Production application version:** 0.1.0  
**Production branch:** main  
**Development branch:** preview  
**Current delivery phase:** Engineering foundation and early validation  
**Operating mode:** Read-only Investment Desk foundation + Trading Desk research and paper-trading foundations. No live trading.

This file summarises the project. The detailed [production-readiness status](production-readiness/status.md) is the canonical tracker for readiness estimates, evidence, blockers and progress. The [production-readiness checklist](production-readiness/checklist.md) defines the stable acceptance requirements. The [backlog](BACKLOG.md) tracks engineering work; the [roadmap](roadmap/roadmap.md) tracks sequencing and exit gates; the [changelog](../CHANGELOG.md) records production releases.

## Executive summary

The project has moved beyond documentation-only foundations. A static Cloudflare Pages dashboard is deployed, Cloudflare Access and separate Preview/Production environments have been configured by the owner, and the repository contains deterministic market-data, indicator, strategy-configuration, portfolio-analytics and backtesting foundations.

The dashboard is still a presentation shell. It does not yet display connected, reconciled personal holdings or connected market data. No market-data provider is connected, no strategy is activated, paper account bootstrap is implemented in Preview; no paper order-execution engine is implemented, no broker order integration exists, and no live trading is authorised.

## Latest implementation update — 2026-12-23\n\n- TD-019 merged into Preview (PR #51). Migration 0005 applied and verified against Preview D1: source-artifact, cost-basis and provider-value observation tables plus six append-only triggers.\n- TD-020 adds a strict HDFC SKY AI CSV parser, non-persisting reconciliation preview, explicit confirmation endpoint and owner-only review page linked from the Investment Desk. CSV values are stored separately with `provider_ai_analysis` provenance and `unverified` confidence; the existing statement valuation and NSE price evidence are not updated.\n- Symbol matching is exact against the imported snapshot's canonical `symbol` field and quantity. Where the HDFC PDF importer has no resolved symbol, the CSV row is surfaced as unmatched rather than guessed.\n- TD-020 remains under CI and Preview validation; no Production or Production D1 changes.\n\n## Delivered foundations

| Area | Current state | Evidence / notes |
|---|---|---|
| Project governance | Implemented baseline | Charter, architecture, operating mandates, risk policy and decision records |
| Versioning | Baseline established | VERSION, CHANGELOG.md and docs/versioning.md; release tag remains outstanding |
| Dashboard | Deployed static foundation | Investment Desk, Trading Desk and System Health views; illustrative values only |
| Access and environments | Owner-configured | Cloudflare Access protection and separate Preview/Production environments |
| D1 foundation | Initial migration applied | Portfolio snapshot, position and exception tables; owner confirmed migration in both environments |
| Contract foundation | Implemented | Versioned JSON schemas, synthetic fixtures and validation CI |
| HDFC SKY statement import | Implemented foundation | PDF statement parsing and reconciliation checks; no live broker API implied |
| Strategy configuration | Implemented | Versioned schema/validation and persistent SQLite registry with lifecycle/audit events |
| Market-data core | Implemented | Normalized daily bars, validation, SMA, Wilder RSI and ATR; no provider connected |
| Backtesting core | R1–R14 merged into preview | Deterministic long-only simulator with exchange calendar, bounded marks, corporate-action contract, family Risk Wall, liquidity/cost controls and net liquidation accounting; research only |
| Portfolio analytics | Merged into preview | PR #24; deterministic valuation/concentration and completeness semantics; not yet promoted to main |
| Data-provider decision | Recorded | NSE permitted EOD reference use for Investment Desk only; Upstox read-only candidate remains gated on account-level permission verification |

## In progress / outstanding

| Item | State | What remains |
|---|---|---|
| Backtesting audit | R1–R14 merged into preview | M-02 resolved; M-03 partially mitigated; M-04/M-05 accounting improved. Market impact, circuit handling, regime reporting and durable paper-runtime recovery remain. TRI benchmark comparison is implemented, but approved benchmark data ingestion is not. Conservative circuit-band safeguards are implemented; market-impact and queue modelling remain. R15 D1 paper-ledger schema and R16 Access-protected paper account summary/bootstrap API are merged. Preview D1 migration and account initialisation are verified; paper account balances and positions are read by the dashboard. Preview D1 migration and initialisation have been completed and verified; versioned pause/kill-switch controls are implemented with audit events, and an owner-confirmed Preview setup button is available after migration. Preview D1 migration and initialisation are verified; no order runtime is active. Swing/Positional cash isolation is now implemented in the simulator. |
| Investment Desk integration | Analytics foundation merged into preview | Real data, secure owner-controlled ingestion/persistence, reconciliation and real-holdings validation |
| Production market data | Not connected | Confirm current licensing/permissions and account entitlements before activating a read-only adapter |
| NSE classification and ETF reference data | Model/foundation exists; ingestion pending | Approved source ingestion, versioning and freshness handling |
| Risk Wall | Deterministic backtest component merged into preview via PR #23 | Fixed family limits and result snapshots; paper-runtime integration and durable storage remain |
| Paper execution and ledgers | Preview account foundation verified | Two ₹1.25 lakh accounts initialised; order/fill lifecycle, runtime Risk Wall, reconciliation and monitoring remain |
| Strategy validation | Not started | Historical, out-of-sample, walk-forward and paper-trading evidence |
| Operations and recovery | Partial | Monitoring, backup/restore, incident runbooks and tested rollback |

## Important operating boundaries

- Investment Desk remains read-only. Portfolio actions require explicit owner approval.
- Trading Desk paper capital is ₹2,50,000, split equally between Swing and Positional families. It is simulated capital, not funded capital.
- Approved risk limits and benchmark/evidence gates are documented in Operating Mandates and Risk and Safety.
- NSE website data is not to be used for Trading Desk simulation where its terms prohibit virtual trading/simulation.
- Upstox integration remains gated on verifying current account-level permission and data rights. Use read-only credentials only.
- No broker order API, live order capability or live-trading approval is in scope for the current phase.

## Next milestone

Continue backtesting evidence gaps (market impact/circuit handling and benchmark/regime reporting), then implement durable paper-runtime Risk Wall state and reconciliation, and complete market-impact/circuit safeguards and regime reporting. Keep preview-only work out of main until the production promotion gate is met. Do not promote preview work to main without a separate production promotion decision.

## Update discipline

Update the detailed production-readiness tracker after material implementation, verified test results, merges, provider decisions or deployments. Update this summary when the project phase or major delivery state changes. Record completed changes in CHANGELOG.md only when they are part of a production release. Keep speculative or unapproved work in the backlog as proposed, not as committed scope.


**Security:** Cloudflare Access JWT failure diagnostics (PR #20) merged into production `main` and synced to `preview` via PR #32. Diagnostic reason codes are server-log only; client responses remain generic.


### Preview paper account bootstrap verified (2026-12-22)

The owner confirmed migration 0002 in `vtr-trading-preview` and the authenticated paper summary API returned two active accounts: Swing and Positional, each with ₹1,25,000 initial capital and cash, zero open positions, and simulation-only status. Production D1 was not modified. This is not an active order runtime.
