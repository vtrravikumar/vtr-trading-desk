# Production Readiness Checklist

**Scope:** VTR Trading Desk — Investment Desk and Trading Desk  
**Production branch:** `main`  
**Development branch:** `preview`  
**Canonical progress tracker:** [status.md](status.md)  
**Rule:** A checkbox is completed only when implementation and the stated evidence have been verified. Documentation or a stub alone is not completion.

## Readiness gates

- [ ] **Gate 1 — Engineering correctness:** deterministic calculations, backtesting, order lifecycle, corporate actions, stale-data controls and risk enforcement pass review.
- [ ] **Gate 2 — Reliable data:** data rights, providers, provenance, freshness, quality and reconciliation are verified.
- [ ] **Gate 3 — Paper-trading readiness:** paper engine, ledgers, Risk Wall, persistence, recovery and monitoring work end to end.
- [ ] **Gate 4 — Evidence and validation:** historical, out-of-sample, walk-forward and paper-trading evidence meets the approved thresholds.
- [ ] **Gate 5 — Operational production readiness:** security, observability, backup/restore, deployment, incident response and owner sign-off are complete.

Passing these gates establishes readiness only for the approved paper-trading scope. Live trading requires a separate decision and review.

## 1. Architecture and engineering foundations

- [x] Separate Investment Desk and Trading Desk mandates.
- [x] Separate Swing and Positional capital, ledgers and risk budgets in the approved design.
- [x] Approved capital and risk-limit specifications documented.
- [x] Versioned data contracts, schemas and synthetic fixtures.
- [x] NSE instrument eligibility screening foundation.
- [x] Strategy configuration schema, validation and registry.
- [x] Deterministic daily market-data core and SMA, Wilder RSI and ATR.
- [x] Initial deterministic daily-bar backtesting foundation.
- [x] GitHub Actions contract/test workflow.
- [x] `main` production and `preview` development branch convention.
- [x] Cloudflare Pages dashboard foundation deployed.
- [ ] Complete backtesting audit remediation and independent review.
- [ ] Finalise release tagging, rollback and operational release procedures.

## 2. Investment Desk

- [x] HDFC SKY statement importer foundation and reconciliation checks.
- [x] Deterministic portfolio valuation and concentration analytics foundation.
- [x] Four-level NSE sector classification model and version-aware classification repository.
- [x] Incomplete and unresolved valuation states; suppress authoritative totals/alerts when required inputs are incomplete.
- [x] Connect and verify authoritative daily market prices for every reconciled holding, including source, timestamp, freshness and missing-price exceptions, for the tested Preview session. (REL-036 / PR #134; owner-confirmed 2026-12-24 Bhavcopy import verified 19/19 in Preview D1. Manual upload only; unattended retrieval and Production remain gated.)
- [x] Persist the full unique NSE CM equity (`EQ`) EOD universe separately from portfolio valuation in Preview; migration 0006 and owner-confirmed 2026-12-24 session import verified 2,814 unique ISIN rows (REL-037 / PR #134). Automated retrieval and Production ingestion remain gated.
- [ ] Connect reliable ETF constituents, weights and AUM data.
- [ ] Implement secure owner-controlled portfolio import and reconciliation workflow. (Authenticated API validation exists; PDF-to-import provenance workflow remains incomplete.)
- [x] Provide an authenticated read API for the latest snapshot and its positions, including completeness and provenance metadata.
- [x] Connect a holdings table in the dashboard to the authenticated portfolio API; show explicit empty/incomplete states rather than sample holdings.
- [ ] Import the latest HDFC SKY statement and reconcile all 19 holdings against statement totals and quantity buckets.
- [ ] Persist an immutable reconciled holdings snapshot in Preview D1 without committing personal data to GitHub.
- [ ] Resolve every holding to a canonical NSE instrument identity using ISIN and verified symbol mapping.
- [ ] Persist immutable daily portfolio snapshots and positions in D1.
- [ ] Revalue every holding using the latest permitted official NSE EOD close and record its exact as-of date, source and retrieval timestamp.
- [ ] Replace all Investment Desk sample values with verified portfolio values and visible stale/missing-price states.
- [ ] Validate calculations against reconciled real holdings.
- [ ] Complete allocation, concentration, history, watchlist and exception views.
- [ ] Add monitoring for valuation freshness and reconciliation failures.

## 3. Trading Desk engine and backtesting

- [x] Normalised daily-bar model and deterministic indicator calculations.
- [x] Initial long-only cash-equity backtesting simulator.
- [x] Next-session execution baseline and conservative stop/target handling.
- [x] Initial performance metrics and execution-cost hooks.
- [x] H-02: explicit NSE exchange-session calendar and correct pending-entry expiry.
- [x] H-03: deterministic pending-entry/exit lifecycle; exits cannot be overwritten by entries.
- [x] H-04: bounded stale marks and safe handling of suspended, delisted or truncated instruments.
- [x] H-05: corporate-action treatment for splits, bonuses, dividends and adjustment provenance.
- [ ] H-06: deterministic Risk Wall enforcement in backtest and paper execution. (Backtest enforcement is implemented; paper-runtime enforcement remains.)
- [x] M-02: deterministic same-open exit/entry ordering and cash-availability policy.
- [ ] M-03: liquidity, volume, participation, spread, impact and circuit-limit constraints.
- [ ] M-04: realistic, explicit brokerage, statutory charge, spread and slippage model.
- [x] M-05: unambiguous gross/net realised P&L, unrealised P&L and cost accounting.
- [x] M-06: exchange-session-based holding periods and return calculations.
- [ ] M-07: annualised return, regime, benchmark-relative, exposure and expectancy metrics.
- [ ] L-01 to L-04: turnover annualisation, drawdown scope, input hardening and exact metric tests.
- [ ] Remove only audit expected-failures whose findings have been fixed and verified.
- [ ] Complete independent backtesting audit with no unresolved critical/high findings for the intended scope.

## 4. Market data and reference data

- [ ] Verify current Upstox account-level entitlements and terms.
- [ ] Obtain confirmation that intended automated private research, historical storage, backtesting and paper-trading use is permitted.
- [ ] Keep provider credentials read-only; do not request or store order permissions.
- [ ] Implement provider-neutral market-data adapter and source registry.
- [ ] Validate exchange timestamps, session calendars, corrections and corporate actions.
- [ ] Enforce intraday freshness (15 minutes during market hours) and fail closed on stale critical data.
- [ ] Establish approved Nifty 500 TRI primary benchmark source. (Comparison contract exists; approved data source and ingestion remain outstanding.)
- [ ] Establish Nifty MidSmallcap 400 TRI secondary and Nifty 50 TRI reference sources.
- [ ] Establish approved ETF constituent, weight and AUM sources.
- [ ] Record source, licence/permission, as-of time, freshness and data-quality exceptions.
- [ ] Test provider outage, delayed data, missing bars and recovery behaviour.

## 5. Risk Wall and capital controls

Apply independently to each approved ₹1,25,000 strategy-family allocation.

| Control | Approved limit |
|---|---:|
| Planned risk per trade | ₹625 (0.5%) |
| Aggregate open stop risk | ₹2,500 (2.0%) |
| Daily loss | ₹1,875 (1.5%) |
| Weekly loss | ₹3,750 (3.0%) |
| Peak-to-trough drawdown | ₹10,000 (8.0%) |
| Maximum position notional | ₹25,000 (20.0%) |
| Concurrent positions | 5 |

- [x] Enforce planned risk per trade, including costs and slippage. (Backtest Risk Wall.)
- [x] Enforce aggregate open stop risk. (Backtest Risk Wall.)
- [x] Enforce daily and weekly loss limits using realised and unrealised P&L and all applicable costs. (Backtest Risk Wall.)
- [x] Enforce peak-to-trough drawdown from highest recorded family equity. (Backtest Risk Wall.)
- [x] Enforce maximum position notional and concurrent positions. (Backtest Risk Wall.)
- [x] Reject missing, invalid or breached stops and fail closed on critical missing data. (Backtest Risk Wall.)
- [ ] Persist risk state across process restarts; no reset loopholes.
- [x] Pause new entries and require review after a breach. (Backtest Risk Wall; paper runtime pending.)
- [ ] Keep immutable, attributable risk-decision and override audit records.
- [ ] Test boundary values, simultaneous events, restart recovery and attempted overrides. (Restart recovery and complete runtime override tests remain.)
- [ ] Confirm the Risk Wall is shared consistently by backtest and paper engine. (Paper engine does not exist yet.)

## 6. Paper trading

- [ ] Implement paper order management and deterministic order-state transitions. (Deferred until the Investment Desk live-valuation milestone is accepted.)
- [ ] Implement realistic simulated fills, partial fills, rejections, gaps and costs.
- [ ] Integrate the Risk Wall before every simulated entry.
- [ ] Maintain independent Swing and Positional cash, positions, orders and P&L.
- [ ] Persist orders, positions, cash, fills and audit events.
- [ ] Implement idempotency, reconciliation and restart recovery.
- [ ] Expose pending, rejected, expired and filled orders clearly.
- [ ] Implement kill switch, safe pause and operator alerts.
- [ ] Test data outages, process restarts, duplicate events and reconciliation mismatches.
- [ ] Complete at least six calendar months of paper trading.
- [ ] Complete at least 20 paper trades; extend observation up to 12 months if the sample is insufficient, then classify as inconclusive.

## 7. Strategy validation and promotion

- [ ] Define versioned Swing strategies, entries, exits, stops and time stops.
- [ ] Define versioned Positional strategies, entries, exits, stops and time stops.
- [ ] Use at least five years of historical data where available.
- [ ] Obtain at least 100 completed historical trades per strategy where data permits.
- [ ] Include realistic brokerage, statutory charges, taxes, spread, slippage and market impact.
- [ ] Address survivorship bias, look-ahead bias, delisted instruments and point-in-time universe membership.
- [ ] Test bull, bear and sideways regimes.
- [ ] Reserve at least 30% of data as untouched out-of-sample data.
- [ ] Perform walk-forward evaluation without tuning on the reserved period.
- [ ] Compare with Nifty 500 TRI as primary benchmark and approved secondary references.
- [ ] Evaluate net returns, risk-adjusted performance, drawdown, exposure and stability.
- [ ] Require positive net performance after costs and better risk-adjusted performance than the primary benchmark.
- [ ] Resolve all data, risk, operational, reconciliation, security and audit failures before promotion.
- [ ] Require explicit owner approval for every strategy promotion.
- [ ] Treat insufficient evidence as inconclusive, not a pass.

## 8. Dashboard and user experience

- [x] Responsive dashboard shell with Investment Desk, Trading Desk and System Health sections.
- [x] Cloudflare Pages deployment foundation.
- [ ] Replace illustrative values with verified portfolio and market data.
- [ ] Show per-holding quantity, latest NSE close, market value, valuation date/time, source and freshness.
- [ ] Show portfolio total only when all required holdings are valued; otherwise show partial value and explicit exceptions.
- [ ] Show invested value and unrealised P&L only after cost basis is reconciled from an authoritative source.
- [ ] Show source, timestamp and freshness beside market/portfolio values.
- [ ] Display data-feed, ingestion, reconciliation and application health.
- [ ] Add Swing and Positional performance and paper-position views.
- [ ] Show open risk, capital utilisation, loss limits and drawdown.
- [ ] Show pending, expired, rejected and filled order states.
- [ ] Add strategy research, benchmark and validation reports.
- [ ] Add audit, approval and incident history.
- [ ] Verify responsive, accessibility and error/empty-state behaviour.

## 9. Security, operations and recovery

- [x] Cloudflare Access protection configured for the dashboard domain.
- [x] Separate Preview and Production environments configured.
- [x] Separate Preview and Production D1 databases configured.
- [ ] Verify authentication and authorisation for every sensitive API and data operation.
- [ ] Verify secret isolation, least privilege, rotation and provider credential scope.
- [ ] Add audit-log integrity, retention and access controls.
- [ ] Define and test database backups and restoration.
- [ ] Add application, data-feed, scheduled-job and reconciliation monitoring.
- [ ] Alert on stale data, missed jobs, risk breaches and failed deployments.
- [ ] Test rollback and recovery from a bad deployment.
- [ ] Complete dependency, application and infrastructure security reviews.
- [ ] Define incident response, operator runbooks and escalation.
- [ ] Test restart and disaster-recovery procedures.
- [ ] Verify no secrets, personal holdings or sensitive logs leak into public assets or CI output.

## 10. Release and authority boundaries

- [ ] All required CI checks pass on the release candidate.
- [ ] Preview acceptance and production deployment are separately verified.
- [ ] Release version, changelog and tag agree.
- [ ] Production smoke tests pass using non-trading/read-only scope.
- [ ] Backups and rollback path are confirmed before release.
- [ ] Owner signs off on the production scope and known limitations.
- [ ] Live trading remains disabled and unauthorised unless separately approved after fresh broker, legal/regulatory, security and risk review.

## Completion policy

1. Tick an item only when its acceptance evidence is available and verified.
2. Keep this checklist as the stable set of requirements; record current progress, evidence, blockers and estimates in [status.md](status.md).
3. Update the status tracker after meaningful merges, verified tests, provider decisions and deployment changes.
4. Do not infer readiness from code volume, passing synthetic tests or a deployed static dashboard.
5. Never treat a paper-trading readiness milestone as live-trading authorisation.


## Release gate checkpoint — 2026-12-24

- [x] Production holdings table aligned with the validated eight-column layout (PR #110 merged; deployment succeeded).
- [x] Production Python contract-test path filters corrected (PR #115 merged).
- [x] Preview portfolio PDF and AI CSV imports require exact Preview environment (PR #113 merged).
- [x] Preview cost-basis wording is concise while internal provenance/confidence remains unchanged (PR #116 merged).
- [x] Informational branch divergence monitor added (PR #117 merged).
- [x] Require exact Preview environment for all remaining state-changing APIs (PR #118 merged; exact Preview guard regression coverage included).
- [ ] Verify Preview deployments for `a450e8c0` and `9fde763c` complete successfully and perform authenticated browser smoke tests.
- [ ] Reconcile Preview D1 schema and migration ledger without writing to either database until separately approved.
- [ ] Reduce the 279/59 branch divergence through reviewed, focused promotions; no whole-branch merge.
- [ ] Complete independent security and production-readiness audit before resuming feature development.


## Branch reconciliation checkpoint — 2026-12-24 (after PR #120)

- [x] Restore the holdings-layout regression test in Preview (PR #120 merged; Contract Tests run #405 and Release Parity run #16 succeeded on `09ff190b0098195e18389f849631bb9dd81457c4`).
- [x] Audit dashboard differences and confirm the EOD ticker and paper-summary refresh are present in Preview; preserve Preview-only behaviour rather than copying Production dashboard code wholesale.
- [x] Confirm shared authentication middleware and portfolio summary API are byte-identical across `preview` and `main`.
- [x] Confirm Wrangler D1 bindings are intentionally environment-specific; no config sync or database copy performed.
- [ ] Complete authenticated browser acceptance of the deployed Preview build; successful GitHub CI alone is not deployment/browser acceptance.
- [ ] Complete semantic audit of remaining main-only history and files; current compare is 59 Production-only commits and 285 Preview-only commits (history counts, not missing-feature counts).
- [ ] Prepare a focused, reviewed Production promotion plan after Preview parity; PR #96 remains unmergeable and must not be merged as-is.


## Semantic branch-tree audit — 2026-12-24 (Pass 5)

- [x] Compare complete recursive file trees for `main` and `preview`.
- [x] Review the only main-only path, `tests/production-import-guard.test.mjs`, and confirm it is a legacy duplicate superseded by `tests/portfolio-import-environment.test.mjs` in Preview.
- [x] Confirm Preview's stronger import-environment tests cover PDF and AI CSV denial for production, missing and unknown APP_ENV, plus expected Preview guard progression.
- [x] Identify Preview-only market-data, paper API, migration and test assets as Preview-side capabilities—not automatic Production promotion candidates.
- [ ] Decide and record the precise limited v1.0 Production promotion scope after authenticated Preview acceptance and owner review.
- [ ] Reduce commit-history divergence using a reviewed integration strategy; current compare is 59 Production-only and 286 Preview-only commits. Tree parity does not imply history parity.


### Branch reconciliation checkpoint — 2026-12-24 (Pass 6)

- [x] Merge the semantic branch-tree audit documentation (PR #122; Preview commit `38366b21`).
- [x] Verify Release Parity workflow success on the PR #122 merge commit (run #20).
- [x] Record current history divergence as 59 Production-only / 287 Preview-only commits; do not interpret these as missing-feature counts.
- [ ] Verify stable Preview deployment at `tradingpreview.vtrrk.in` and complete authenticated read-only browser smoke tests.
- [ ] Define the limited v1.0 Production promotion scope and review every candidate file/configuration/migration before promotion.
- [ ] Keep PR #96 unmerged; do not use a wholesale branch merge to reconcile history.


## Production portfolio integrity checkpoint — 2026-12-24

- [x] Confirm Production D1 migration ledger records migrations 0001–0006.
- [x] Confirm Preview D1 migration ledger records the same migrations 0001–0006.
- [x] Verify Production opening import, snapshot and 19 holdings are present.
- [x] Verify 19 cost-basis, 19 provider-value and 19 holding-price observations are present.
- [x] Verify Production valuation header and all 19 valuation lines reconcile to ₹2,55,483.89.
- [x] Verify all 19 imported cost-basis observations remain explicitly unverified.
- [x] Run PRAGMA foreign_key_check against both D1 databases; both returned zero violations.
- [x] Verify environment isolation: Production paper accounts/market-wide EOD rows are zero; Preview paper accounts/market-wide EOD rows remain isolated in Preview.
- [x] Verify current Cloudflare Pages deployment status, APP_ENV and D1 binding for both environments.
- [x] Read the authenticated Preview dashboard and confirm the reconciled 19-position view is displayed.
- [ ] Complete authenticated Production portfolio-summary/API smoke test from the Production dashboard.
- [ ] Verify the deployed Access audience configuration through successful authenticated API behaviour; secret values cannot be read back from Cloudflare settings.
- [ ] BACKLOG — Backup is not configured; owner explicitly deferred backup configuration and restore rehearsal on 2026-12-24. Skip for now, revisit later; not a Production-readiness blocker.
- [ ] Review the current five-commit Preview delta and one Production-only commit path-by-path; do not merge either branch wholesale.
- [ ] After Production integrity sign-off, begin the Upstox private-use quote integration in Preview. Keep Upstox intraday observations separate from authoritative NSE EOD records.
- [ ] Keep unattended NSE retrieval blocked until the required data-use permission is established.



### NSE EOD Preview acceptance — 2026-12-24 (PR #134)

- [x] Merge PR #134 into Preview only; Contract Tests 89/89 and Release Parity passed.
- [x] Verify successful Preview Pages deployment with `APP_ENV=preview` and the Preview D1 binding.
- [x] Complete authenticated owner-confirmed manual import of official NSE final Bhavcopy for 2026-12-24; UI reconciled all 19/19 portfolio holdings.
- [x] Independently verify Preview D1: 19 portfolio EOD observations, 2,814 unique NSE EQ market rows, complete 19/19 valuation, zero unresolved positions and 19 valuation lines.
- [x] Independently verify Production D1 remained untouched for 2026-12-24: zero portfolio price observations, zero market-wide EOD rows and zero valuation records.
- [ ] Do not treat manual Preview acceptance as approval for unattended NSE retrieval or Production import; data-rights and Production release gates remain open.
- [x] Complete authenticated Production read-only API smoke test; owner screenshot on 2026-12-25 shows API health Online and Portfolio API Connected · complete. [ ] Verify Access audience behaviour. Backup artifact/restore rehearsal: DEFERRED to backlog per owner decision on 2026-12-24; not a blocker.
- [ ] Review all 17 changed paths and the one Production-only commit before any focused Production promotion; exclude Preview-only Upstox quote work and preserve environment-specific bindings.
