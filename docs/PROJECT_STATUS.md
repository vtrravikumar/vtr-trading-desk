# VTR Trading Desk — Project Status

**Last updated:** 2026-12-23  
**Production application version:** 0.1.0  
**Target release:** v1.0.0 for private self-consumption on 2027-01-01  
**Engineering target:** Production-ready for limited self-consumption scope by 2026-12-31  
**Production branch:** main  
**Development branch:** preview  
**Operating mode:** Read-only Investment Desk + Trading Desk research foundations; paper execution is not yet operational; no live trading.

The dated execution plan is [V1.0 Self-Consumption Delivery Plan](roadmap/v1.0-self-consumption-plan.md). The canonical readiness tracker is [production-readiness/status.md](production-readiness/status.md), requirements are in [production-readiness/checklist.md](production-readiness/checklist.md), and the prioritised queue is [BACKLOG.md](BACKLOG.md).

## Executive summary

The Preview Investment Desk now displays the imported HDFC statement value and 19 reconciled holdings, with average cost, invested value, provisional unrealised P&L and P&L percentage derived from separately persisted AI cost-basis observations. Those observations are explicitly labelled unverified. The CSV import and dashboard read path are working in Preview; Production remains on version 0.1.0 and has not been changed.

TD-021 (PR #53) added exact ISIN-based AI CSV matching and import confirmation. TD-022 (PR #54) connected persisted cost-basis observations to the portfolio summary API and Investment Desk. Preview D1 retains the imported records; no CSV re-upload is required.

## Verified delivery — 2026-12-23

- Preview D1 contains one AI CSV source artifact, 19 cost-basis observations and 19 provider-value observations for the latest 19-position HDFC snapshot.
- TD-021 merged to Preview: exact ISIN + quantity reconciliation; no fuzzy or guessed instrument matching.
- TD-022 merged to Preview: summary API reads latest per-position cost-basis observations and exposes average cost, invested value, P&L, P&L %, coverage and confidence.
- Investment Desk displays ₹2,57,780.99 statement portfolio value, ₹2,67,914.90 imported invested value and -₹10,133.91 / -3.78% provisional unrealised P&L for the current snapshot. AI cost basis is unverified and these P&L figures are not broker-confirmed.
- Preview dashboard screenshot confirms the new fields are visible. System Health status labels were corrected in Preview by PR #56 and the deployed screen is visible.
- Preview-only changes. Production branch and Production D1 untouched.

## REL-037 — Market-wide NSE EOD marquee (merged to Preview)

- Scope: all unique NSE CM cash-market equity rows with series `EQ`; ETFs, bonds, REITs and other series are excluded.
- Owner-confirmed Bhavcopy import will append every valid unique EQ price to a separate `nse_market_eod_prices` table, while portfolio observations and valuation remain separate.
- Investment Desk ticker will show all NSE EQ symbols, EOD close and day change; the user's own holdings are highlighted.
- Source remains manually uploaded NSE CM final Bhavcopy; no automated download or redistribution.
- PR #71 merged to Preview (merge commit `8f3703fe`). Contract Tests run #301 passed; Cloudflare Preview deployment succeeded. Migration 0006 was applied and verified in Preview D1; table and append-only triggers exist, with zero market rows pending the first owner-confirmed import. Production remains untouched.

## Delivered foundations

| Area | Current state | Evidence / notes |
|---|---|---|
| Project governance and versioning | Implemented baseline | Charter, mandates, decisions, VERSION and changelog |
| Dashboard and access | Deployed | Separate Preview/Production and Cloudflare Access |
| HDFC statement ingestion | Working in Preview | Server-side PDF extraction, reconciliation and explicit owner confirmation |
| AI CSV reconciliation | Working in Preview | Exact ISIN + quantity matching; provenance `provider_ai_analysis`, confidence `unverified` |
| Portfolio summary | Working in Preview | Reads persisted cost basis and calculates invested value and P&L |
| Investment Desk | Working in Preview | Per-position average cost, invested value, market value, P&L and P&L % |
| Strategy configuration | Foundation implemented | Versioned schema and persistent registry |
| Market-data/indicator core | Implemented foundation | Deterministic daily bars, SMA, RSI and ATR; no provider connected |
| Backtesting | Foundation implemented | Deterministic simulator and backtest RiskWall; validation/evidence gaps remain |
| Paper accounts | Preview foundation verified | Two separate ₹1.25 lakh simulated accounts; no complete order runtime |
| AI Copilot | Planned | Research framework documented; operational assistant not yet implemented |

## Outstanding critical path

1. Independently validate portfolio arithmetic, API edge cases and regression behaviour (REL-024).
2. Confirm market-data source rights and provider choice (REL-025).
3. Implement permitted market-data ingestion or explicitly ship manual/imported mode (REL-026).
4. Finish backtest audit and document unsupported execution assumptions.
5. Decide whether full paper runtime can pass lifecycle, RiskWall, ledger and recovery tests by the deadline. If not, keep it disabled and out of the v1.0 operational claim.
6. Complete Access/security review, D1 backup/restore rehearsal, rollback/runbooks and release acceptance.

## Operating boundaries

- Preview is development; main is production. No Production promotion without explicit owner approval.
- HDFC statement values are statement-backed; AI CSV cost-basis values remain unverified.
- No market-data provider is currently connected; daily automated refresh is not yet active.
- AI is advisory/research-only and cannot alter risk limits or execute orders.
- No live broker integration, live order capability or live-trading authority.
- Do not use NSE data for prohibited simulation/storage/redistribution. Source permissions must be verified first.

## Preview / Production release discipline — 2026-12-24

- Branch audit found 276 commits unique to `preview` and 57 unique to `main` from common base `0ba0f35a`; a wholesale merge is unsafe.
- Cloudflare confirmed the production deployment at `d8778afb` and Preview branch deployment at `23a2379a`. These are audit snapshots, not assertions of branch parity.
- Draft PR #112 documents the dependency-ordered reconciliation and migration controls. PR #110 contains the focused Production UI correction; Contract Tests passed. Canonical Preview visual validation confirms eight aligned columns and accessible ISIN labels; the PR branch deployment remains Access-protected.
- PR #113 applies explicit Preview-only environment checks to the persisted PDF and CSV portfolio import endpoints. Contract Tests run #395 passed (221 Python, 74 Pages); it remains unmerged.
- PR #114 adds informational branch divergence reporting; latest run #2 passed and reports 276 Preview-only and 57 Production-only commits. PR #115 adds the missing Python source/config triggers to Production Contract Tests; run #396 passed (57 Python, 9 Pages). Both remain open and unmerged.
- Production migration records 0001–0005 are present. Preview has no `d1_migrations` table despite expected schema objects. Do not run migration state commands that write or copy D1 data until this discrepancy is reviewed and explicitly approved.
- No Production D1 data was modified or copied. No personal position rows were read or copied during this release audit; read-only schema and aggregate-count queries were used.

## Update discipline

After each milestone, update this file, [the dated v1.0 plan](roadmap/v1.0-self-consumption-plan.md), [BACKLOG.md](BACKLOG.md), and the production-readiness tracker with PR/commit, tests and deployment evidence. Mark work complete only after verification. Keep Preview and Production release identity distinct.
