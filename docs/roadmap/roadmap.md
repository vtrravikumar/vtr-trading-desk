# Delivery Roadmap

**Last updated:** 2026-12-21  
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
| M1.4 | Backtesting core | Complete foundation | Deterministic daily-bar simulator and metrics; synthetic tests only |
| M1.5 | Secure portfolio ingestion | Planned | Authenticated owner import, reconciliation, immutable D1 snapshots |
| M1.6 | Licensed market-data adapter | Gated | Read-only provider integration after account-level terms and permissions are verified |
| M1.7 | Investment Desk dashboard data | Planned | Real reconciled portfolio summary, explicit freshness and exception states |
| M2.0 | Research workflow | Planned | Provider-neutral model gateway and sourced Chief/Scout/Judge workflow |
| M2.1 | Strategy validation | Planned | Strategy interfaces, realistic backtests, holdout/walk-forward and benchmark reports |
| M3.0 | Paper-trading engine | Planned | Risk Wall, separate family ledgers, paper order lifecycle and reconciliation |
| M3.1 | Paper-trading evidence | Planned | Minimum duration/trade sample and promotion evidence gates |
| M4.0 | Controlled live pilot assessment | Not authorised | Separate explicit decision only after independent review and all prerequisites |

## Current focus: M1.1

The previous M1.1 pull request is not mergeable on its current branch and contains known correctness gaps. It must be reconstructed on current `main`, not force-merged.

Required corrections before acceptance:
- Distinguish unresolved instrument count from positions that cannot be valued.
- Never present a partial sum as a complete portfolio total.
- Surface missing/unknown asset classes as unresolved coverage where they affect concentration.
- Validate price provenance using source evidence and timestamps, not only a caller-provided status string.
- Include ETF constituent look-through in single-name and sector exposure when complete and dated; mark incomplete otherwise.
- Preserve owner-controlled Core / Tactical-Satellite / Unclassified classification without AI inference.
- Record the NSE classification version/effective date and preserve historical classification versions.
- Test concentration denominator, unknown data, incomplete valuations and no-double-counting.

Only after M1.1 analytics is trustworthy should authenticated import and D1 persistence become the next implementation slice.

## Phase gates

### Phase 0 — Foundation
**Status: Core decisions and engineering foundations substantially complete; remaining work is integration-oriented.**

Exit still requires a reliable portfolio analytics/import boundary, verified external data permissions and operational controls to be demonstrated rather than merely documented.

### Phase 1 — Research Desk
**Status: Not yet operational.**

Build evidence ingestion, provider-neutral model gateway, Chief/Scout/Judge workflows and reproducible research reporting. AI remains asynchronous and advisory.

### Phase 2 — Validation Lab
**Status: Backtesting foundation exists; validation programme not complete.**

Add licensed historical data, strategy interfaces, realistic cost models, holdout/walk-forward testing and regime-aware reporting. A simulator foundation is not evidence of strategy performance.

### Phase 3 — Paper Trading
**Status: Not started.**

Implement deterministic Risk Wall, separate family ledgers, paper execution lifecycle, idempotency, reconciliation, kill switch, monitoring and incident procedures. Paper operation must meet the approved evidence duration and trade sample.

### Phase 4 — Controlled Live Pilot
**Status: Not authorised or scheduled.**

Requires a separate explicit owner decision, current legal/regulatory/broker review, independent security review, capital/risk approval, operational evidence and tested emergency procedures. No earlier milestone automatically grants live-trading authority.

## Release mapping

Application releases follow [Semantic Versioning policy](../versioning.md). The application version is separate from database migration numbering. Preview-only work does not change the production version. A production release must update `VERSION`, `CHANGELOG.md` and the dashboard version together and be marked with a Git tag.
