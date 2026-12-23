# Delivery Roadmap

**Last updated:** 2026-12-23  
**Production baseline:** `0.1.0`  
**Target:** v1.0.0 self-consumption release on 2027-01-01; production-readiness target 2026-12-31.

The dated, acceptance-gated execution plan is [V1.0 Self-Consumption Delivery Plan](v1.0-self-consumption-plan.md). It records the product direction, milestones REL-023 through REL-030, release gates and AI Copilot scope. This is an aggressive target, not permission to waive safety, data-rights, testing or operational requirements.

## Milestone map

| Milestone | Focus | Status | Exit outcome |
|---|---|---|---|
| M0 | Requirements, operating mandates and architecture | Complete | Owner decisions and safety boundaries recorded |
| M1.0 | Contracts and validation foundation | Complete | Versioned schemas, fixtures and CI |
| M1.1 | Investment Desk analytics | Preview working | HDFC holdings, ISIN reconciliation, cost-basis read path and P&L display; AI cost basis explicitly unverified |
| M1.2 | Strategy configuration | Foundation implemented | Versioned registry; no strategy activated |
| M1.3 | Market-data and indicators core | Foundation implemented | Deterministic daily bars and indicators; no provider connected |
| M1.4 | Backtesting core | Foundation implemented; evidence gaps remain | Deterministic simulator and backtest RiskWall; strategy validation not complete |
| M1.5 | Secure portfolio ingestion | Preview working | Owner-authenticated HDFC statement and AI CSV reconciliation |
| M1.6 | Licensed market-data adapter | Gated | Provider only after source rights/entitlements verified |
| M1.7 | Investment Desk dashboard | Preview working | Statement value, 19 holdings, imported average cost and provisional P&L |
| M2.0 | AI research workflow | Planned | Source-grounded, asynchronous research and explanation copilot |
| M2.1 | Strategy validation | Planned | Historical, holdout and walk-forward evidence |
| M3.0 | Paper-trading engine | Partial foundation | Preview paper accounts exist; order lifecycle/runtime risk/recovery remain |
| M3.1 | Paper-trading evidence | Not started | Sufficient paper operation and reviewed results |
| M4.0 | Controlled live pilot assessment | Not authorised | Separate explicit decision only |

## Immediate delivery focus

1. REL-023 — align System Health and project documentation with verified Preview reality.
2. REL-024 — independently validate portfolio arithmetic, coverage, provenance and regression behaviour.
3. REL-025/026 — decide and implement permitted daily market-data ingestion; do not claim automatic refresh before it is operating.
4. REL-027/028 — complete backtest/RiskWall audit and decide whether paper runtime can safely be included in v1.0.
5. REL-029/030 — security, recovery, release candidate and owner acceptance.

## Phase gates

### Phase 0 — Foundation
**Status: Core architecture and governance implemented.** Integration and operational evidence remain.

### Phase 1 — Research Desk
**Status: Not yet operational as an AI copilot.** AI signal methodology and provider-neutral architecture are documented; sourced research orchestration and Model Gateway remain to be built.

### Phase 2 — Validation Lab
**Status: Backtesting foundation implemented; validation programme incomplete.** Approved historical data, cost/impact assumptions, out-of-sample and walk-forward evidence remain.

### Phase 3 — Paper Trading
**Status: Preview account/bootstrap foundation verified; no complete paper order runtime.** Implement durable execution, RiskWall integration, reconciliation, recovery and monitoring before claiming operational paper trading.

### Phase 4 — Controlled Live Pilot
**Status: Not authorised or scheduled.** Requires separate explicit owner decision and independent legal, broker, security, risk and operational review.

## Product positioning

HDFC SKY is the broker and source of statements. VTR Trading Desk is the independent investment intelligence and systematic research workspace: cross-holding portfolio diagnostics, strategy screening, reproducible backtesting, policy/risk oversight and source-grounded AI explanations. It is not a replacement broker or order terminal.

## Release mapping

Application releases follow [Semantic Versioning policy](../versioning.md). Preview-only work does not change the production version. A production release must update `VERSION`, `CHANGELOG.md`, dashboard version and Git tag together. Live trading remains outside v1.0.
