# VTR Trading Desk — Project Status

**Last updated:** 2026-12-21  
**Production application version:** `0.1.0`  
**Production branch:** `main`  
**Development branch:** `preview`  
**Current delivery phase:** Foundation / early implementation  
**Operating mode:** Read-only Investment Desk foundation + Trading Desk research and paper-trading foundations. No live trading.

This is the canonical point-in-time status. The [backlog](BACKLOG.md) tracks work items; the [roadmap](roadmap/roadmap.md) tracks sequencing and exit gates; the [changelog](../CHANGELOG.md) records production releases.

## Executive summary

The project has moved beyond documentation-only foundations. A static Cloudflare Pages dashboard is deployed, Cloudflare Access and separate Preview/Production environments have been configured by the owner, and the repository contains deterministic market-data, indicator, strategy-configuration and backtesting foundations.

The dashboard is still a presentation shell. It does not yet display reconciled personal holdings or connected market data. The market-data provider is not connected. No strategy is activated, no broker order integration exists, and no live trading is authorised.

## Delivered

| Area | Current state | Evidence / notes |
|---|---|---|
| Project governance | Implemented baseline | Charter, architecture, operating mandates, risk policy and decision records |
| Versioning | Baseline established | `VERSION`, `CHANGELOG.md`, `docs/versioning.md`; release tag remains to be created |
| Dashboard | Deployed static foundation | Investment Desk, Trading Desk and System Health views; illustrative values only |
| Access and environments | Owner-configured | Cloudflare Access protection and separate Preview/Production environments; owner has confirmed setup |
| D1 foundation | Initial migration applied | Portfolio snapshot, position and exception tables; owner confirmed migration in both environments |
| Contract foundation | Implemented | Versioned JSON schemas, synthetic fixtures and validation CI |
| HDFC SKY statement import | Implemented | PDF statement parsing and reconciliation checks; does not imply live API access |
| Strategy configuration | Implemented | Versioned schema/validation and persistent SQLite registry with lifecycle/audit events |
| Market-data core | Implemented | Normalized daily bars, validation, SMA, Wilder RSI and ATR; no provider connected |
| Backtesting core | Implemented | Deterministic long-only daily-bar simulator, configurable costs and performance metrics; synthetic testing only |
| Data-provider decision | Recorded | NSE permitted EOD reference use for Investment Desk only; Upstox read-only candidate gated on account-level permission verification |

## In progress / blocked

| Item | State | What remains |
|---|---|---|
| M1.1 Investment portfolio analytics | Open PR #8; branch diverged / merge conflict | Rebuild on current main and fix completeness, valuation, ETF look-through and concentration coverage issues before merge |
| Authenticated portfolio ingestion | Not complete | Secure upload/import workflow, validation, reconciliation and persistence into D1 |
| Production market data | Not connected | Confirm licensing/permissions and account entitlements before activating Upstox read-only adapter |
| NSE classification and ETF reference data | Not connected | Approved source ingestion, versioning and freshness handling |
| Risk Wall | Not implemented as integrated runtime control | Deterministic family-level risk checks and tests |
| Paper execution and ledger | Not implemented | Paper-only lifecycle, idempotency, reconciliation, kill switch and monitoring |

## Important operating boundaries

- Investment Desk remains read-only. Portfolio actions require explicit owner approval.
- Trading Desk paper capital is ₹2,50,000, split equally between Swing and Positional families. It is simulated capital, not funded capital.
- Approved risk limits and benchmark/evidence gates are documented in [Operating Mandates](mandates/operating-mandates.md) and [Risk and Safety](governance/risk-and-safety.md).
- NSE website data is not to be used for Trading Desk simulation where its terms prohibit virtual trading/simulation.
- Upstox integration remains gated on verifying current account-level permission and data rights. Use read-only credentials only.
- No broker order API, live order capability or live-trading approval is in scope for the current phase.

## Next milestone

**M1.1 — Reconciled Investment Desk portfolio analytics and ingestion.**

First reconstruct the analytics implementation against current `main`, make incomplete valuations explicit, and test direct-equity plus ETF look-through exposure. Then implement a secure owner-controlled import/reconciliation path. Do not load real holdings until the import and access boundaries are verified.

## Update discipline

Update this file whenever a milestone materially changes, a blocker is cleared, or a release is deployed. Record completed changes in `CHANGELOG.md` only when they are part of a production release. Keep speculative or unapproved work in the backlog as proposed, not as committed scope.
