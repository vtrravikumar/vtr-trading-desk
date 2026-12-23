# Delivery Roadmap

**Last updated:** 2026-12-22  
**Production baseline:** `0.1.0`

This roadmap is the sequencing view for delivery. The detailed phase exit criteria remain in [Phased Delivery Roadmap](phases.md); the actionable queue is [Engineering Backlog](../BACKLOG.md).

## Milestone map

| Milestone | Focus | Status | Exit outcome |
|---|---|---|---|
| M0 | Requirements, operating mandates and architecture | Complete | Owner decisions and non-negotiable safety boundaries recorded |
| M1.0 | Contracts and validation foundation | Complete | Versioned schemas, fixtures, eligibility foundation and CI |
| M1.1 | Investment Desk portfolio analytics | In progress / blocked | Trustworthy completeness-aware analytics and tested ETF look-through |
| M1.2 | Strategy configuration | Complete foundation | Versioned configuration schema and persistent registry; no strategy activated |
| M1.3 | Market-data and indicators core | Complete foundation | Validated daily bars and deterministic SMA, Wilder RSI and ATR; no provider connected |
| M1.4 | Backtesting core | Foundation implemented; evidence gaps remain | Deterministic daily-bar simulator, Risk Wall, isolated family cash ledgers and provenance-checked TRI comparison contract; synthetic tests only |
| M1.5 | Secure portfolio ingestion | Planned | Authenticated owner import, reconciliation, immutable D1 snapshots |
| M1.6 | Licensed market-data adapter | Gated | Read-only provider integration after account-level terms and permissions are verified |
| M1.7 | Investment Desk dashboard data | Planned | Real reconciled portfolio summary, explicit freshness and exception states |
| M2.0 | Research workflow | Planned | Provider-neutral model gateway and sourced Chief/Scout/Judge workflow |
| M2.1 | Strategy validation | Planned | Strategy interfaces, realistic backtests, holdout/walk-forward and benchmark reports |
| M3.0 | Paper-trading engine | Planned | Risk Wall, separate family ledgers, paper order lifecycle and reconciliation |
| M3.1 | Paper-trading evidence | Planned | Minimum duration/trade sample and promotion evidence gates |
| M4.0 | Controlled live pilot assessment | Not authorised | Separate explicit decision only after independent review and all prerequisites |

## Current focus: broker-neutral Investment Desk ingestion and backtesting evidence

M1.1 analytics is implemented in Preview by PR #24 but is not yet promoted to production `main`. The Investment Desk data boundary is now explicitly broker-neutral (TD-018): provider-specific files/APIs normalize into canonical instruments, positions, cost-basis and price observations with field-level provenance. HDFC SKY is the first adapter, not the core model. Production promotion requires a fresh review against current `main`, secure ingestion/persistence and validation with real reconciled holdings.

Required corrections before acceptance:
- Distinguish unresolved instrument count from positions that cannot be valued.
- Never present a partial sum as a complete portfolio total.
- Surface missing/unknown asset classes as unresolved coverage where they affect concentration.
- Validate price provenance using source evidence and timestamps, not only a caller-provided status string.
- Include ETF constituent look-through in single-name and sector exposure when complete and dated; mark incomplete otherwise.
- Preserve owner-controlled Core / Tactical-Satellite / Unclassified classification without AI inference.
- Record the NSE classification version/effective date and preserve historical classification versions.
- Test concentration denominator, unknown data, incomplete valuations and no-double-counting.

The backtesting foundation now has a TRI comparison contract (PR #35); benchmark data ingestion remains gated on an approved source and rights. Continue realistic execution safeguards and regime reporting before any strategy validation claims.

## Phase gates

### Phase 0 — Foundation
**Status: Core decisions and engineering foundations substantially complete; remaining work is integration-oriented.**

Exit still requires a reliable portfolio analytics/import boundary, verified external data permissions and operational controls to be demonstrated rather than merely documented.

### Phase 1 — Research Desk
**Status: Not yet operational.**

Build evidence ingestion, provider-neutral model gateway, Chief/Scout/Judge workflows and reproducible research reporting. AI remains asynchronous and advisory.

### Phase 2 — Validation Lab
**Status: Backtesting foundation and benchmark comparison contract exist; validation programme not complete.**

Add approved TRI and licensed historical data, strategy interfaces, calibrated market-impact/circuit handling, holdout/walk-forward testing and regime-aware reporting. A simulator foundation is not evidence of strategy performance.

### Phase 3 — Paper Trading
**Status: Runtime not started; deterministic backtest Risk Wall and family cash isolation exist.**

Implement durable paper ledgers and Risk Wall state, paper execution lifecycle, idempotency, reconciliation, kill switch, monitoring and incident procedures. Paper operation must meet the approved evidence duration and trade sample.

### Phase 4 — Controlled Live Pilot
**Status: Not authorised or scheduled.**

Requires a separate explicit owner decision, current legal/regulatory/broker review, independent security review, capital/risk approval, operational evidence and tested emergency procedures. No earlier milestone automatically grants live-trading authority.

## Release mapping

Application releases follow [Semantic Versioning policy](../versioning.md). The application version is separate from database migration numbering. Preview-only work does not change the production version. A production release must update `VERSION`, `CHANGELOG.md` and the dashboard version together and be marked with a Git tag.
