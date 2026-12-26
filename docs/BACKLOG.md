# Engineering Backlog

**Last updated:** 2026-12-26  
**Current production version:** `0.1.0`

This is the prioritised work queue, not a promise that every item will ship. Statuses distinguish implemented, in progress, blocked and proposed work. Owner-approved policy is not reopened by an implementation task unless new evidence requires a decision.

## P0 — Next / critical path

**Owner direction (2026-12-25): Core Investment Desk first.** Defer further NSE taxonomy work. Prioritise accurate transaction-ledger holdings, average cost and realised/unrealised P&L, permitted NSE EOD valuation/freshness, concentration including Unclassified, reconciliation and data-quality UI. Promote small validated code batches from Preview to Production regularly; target every 2–3 accepted Preview PRs or weekly, whichever comes first. Never merge the full Preview branch wholesale. Each Production batch needs a focused PR, CI, release-parity check and post-deploy smoke test. Production D1 migrations/writes, secrets, provider enablement and personal-data transfers still require separate explicit approval.


## M1.2 — Portfolio Data Confidence & Classification (maintenance / deferred taxonomy)

- **M12-001 — Cost-basis evidence and confidence workflow (P0, implementation in PR #149):** Migration 0007 adds an append-only review ledger; a Preview-only authenticated API enforces exact ISIN + quantity matching; portfolio summary exposes latest review metadata. Review status is separate from observation provenance/confidence, so AI-derived values remain `unverified`. CI contract tests passed on the PR branch. Remaining acceptance: owner review of the contract, Preview D1 migration application/verification, and end-to-end Preview smoke test. No Production writes.
- **M12-002 — Official NSE taxonomy ingestion (deferred, not a core release blocker):** The four-level reference taxonomy and CSV import/review infrastructure exist in Preview (PRs #160–#161; migrations 0010–0011 applied to Preview D1). Do not spend further core-delivery time seeking full NSE company mappings. Use Upstox provider-sector observations as practical, explicitly provider-derived metadata when available; keep unresolved instruments in `Unclassified`. Resume official NSE mapping only when an authoritative company-to-ISIN source is obtained and the value justifies the work.
- **M12-003 — Concentration calculation integrity (core):** Calculate name and sector exposures from the same dated EOD valuation. Include `Unclassified` in sector exposure so every valued holding contributes; disclose classified coverage and never guess a named sector. Preserve 10% single-name and 30% sector thresholds. Validate arithmetic and partial-valuation behaviour against real holdings.
- **M12-004 — Portfolio data-quality UI (core):** Investment Ledger foundation merged in PR #153. Complete main Investment Desk integration of transaction ledger, cost-basis evidence/confidence, provider provenance, data freshness and exception visibility.

Acceptance gate: schema/API/UI tests, exact-match and ambiguity tests, stale/effective-date tests, arithmetic reconciliation, no silent provenance promotion, and Preview D1 verification. Production code promotions may occur in small, tested batches after Preview acceptance under the owner's standing cadence approval. Production D1 migrations/writes, secrets, provider activation and data transfers remain separately gated. Upstox sector observations are provider-derived metadata, not official NSE taxonomy.


- **REL-038 — NSE Bhavcopy series-aware reconciliation (in progress):** Scope duplicate detection by ISIN + series, surface cross-series ISIN ambiguity explicitly, and prevent a same-ISIN EQ/BE pair from being misrepresented as two independently matched portfolio instruments.

- **REL-037 — Market-wide NSE EOD marquee (merged to Preview; first full-market import validation pending):** Store all unique NSE CM `EQ` rows separately from portfolio valuations; display all NSE-listed equity symbols with close/change and highlight owned holdings; apply Preview migration 0006 and verify full-market import.

**Owner-approved sequencing change (2026-12-22):** Complete the Investment Desk first. Import and reconcile the owner's real HDFC SKY holdings, establish a permitted latest-NSE-price valuation pipeline, and replace dashboard sample values with timestamped, source-attributed portfolio values before resuming paper-order execution. Paper trading remains paused in the roadmap until this read-only Investment Desk milestone is accepted.


| ID | Work item | Status | Acceptance criteria / notes |
|---|---|---|---|
| TD-001 | Reconstruct M1.1 portfolio analytics on current main | Merged into preview by PR #24; production promotion/review remains | New implementation based on current main; resolve review issues; CI passes; incomplete totals cannot appear authoritative |
| TD-002 | Correct valuation completeness semantics | Not started | Missing price/quantity, unresolved instrument and unreconciled holdings produce explicit incomplete/unresolved status and exception totals |
| TD-003 | Complete ETF look-through concentration | Not started | Reliable dated constituents and weights contribute to single-name and sector exposure without double counting; incomplete look-through remains unknown |
| TD-004 | Validate price provenance | Not started | A caller-supplied status alone cannot establish official EOD provenance; source and timestamp evidence are validated |
| TD-005 | Secure owner portfolio import | Preview implementation merged; deployment/owner validation pending | PR #42 server-side PDF intake; PR #44 non-persisting preview, owner review page, explicit confirmation and production-host import block. Verify deployed Preview and actual statement layout. |
| TD-006 | D1 portfolio persistence and reconciliation | Foundation exists | Store immutable snapshots and positions; duplicate/idempotency controls; reconciliation status and audit trail; no silent overwrite |
| TD-007 | Add operational status/API tests | Partially implemented | Test Access boundary, authorised API requests, unauthorised requests, D1 unavailable, malformed payloads and safe error responses |
| TD-008 | Import and reconcile the owner's HDFC SKY holdings | Upload/review workflow merged into Preview (PR #44); actual statement import pending | Verify deployed Preview UI; validate the actual 19-holding statement, ISINs, quantity buckets, server-calculated source digest, statement total and exceptions; explicit owner confirmation before immutable Preview D1 persistence; never store the statement or personal holdings in GitHub |
| TD-009 | Investment Desk latest NSE EOD valuation | P0 — next | For every reconciled holding, resolve canonical NSE instrument identity and retrieve the latest permitted official NSE closing price; persist price date/time, source, retrieval time, checksum/reference and freshness; calculate holding and portfolio value; fail closed on missing/stale/ambiguous prices; no NSE website scraping or prohibited use |
| TD-009A | Replace Investment Desk sample dashboard values | Blocked on TD-008/009 | Show actual holding quantities, latest official close, current value, invested value/P&L only where cost basis is independently reconciled, daily change where valid, portfolio allocation and exceptions; display exact as-of timestamp and source; remove sample values |
| TD-009B | Provider permission and intraday quote decision | Gated | Keep EOD official NSE valuation as baseline; verify current data rights and account/API entitlements before any automated provider feed or intraday quote integration; read-only scope only; no order permissions |

| TD-018 | Broker-neutral portfolio data model and provider adapters | Architecture documented; instrument master, classification observations and transaction journal merged to Preview (PRs #151–#153) | Canonical provider-independent instrument, position, cost-basis, price and provenance contracts; HDFC SKY PDF/AI CSV as first adapters; future brokers plug in without dashboard/core analytics changes; preserve source confidence and immutable observations. |

## P1 — Data and risk foundations

| ID | Work item | Status | Acceptance criteria / notes |
|---|---|---|---|
| TD-010 | Upstox read-only market-data adapter | Preview implementation live-quote verified; promotion gated | Preview contains authenticated LTP quote and historical daily-candle endpoints, synthetic contract tests, owner-only Access boundary and shared environment flag. Live LTP path has returned 18 holding quotes in the authenticated Preview dashboard. Historical candle endpoint still needs a live credential smoke test and data-quality reconciliation. Confirm current private-use policy, preserve provider timestamps/receipt times, and prohibit third-party display/redistribution. No order scope; no Production promotion until acceptance. |
| TD-011 | Market-data freshness and source registry | Not started | Provider, licence/permission, timestamps, corrections, stale-data policy and source health recorded |
| TD-012 | NSE classification ingestion | Not started | Official four-level taxonomy, effective date and version; unknown remains unknown |
| TD-013 | ETF holdings/AUM ingestion | Not started | Source, as-of date, completeness and freshness recorded; no incomplete look-through treated as zero |
| TD-014 | Deterministic Risk Wall | Backtest component implemented; paper runtime pending | Enforce approved per-family risk, exposure, loss and drawdown limits; fail closed; restart-safe state |
| TD-015 | Swing and Positional strategy interfaces | Foundation only | Independent configs, signals, exits, time stops, benchmarks and validation records |
| TD-016 | Backtest hardening | In progress | R1–R14 merged into preview; stale marks, calendar handling, annualised ratios, optional participation cap, side-specific/fixed cost schedules, open-position net P&L, expectancy, annualised return/exposure, net liquidation equity, execution-cost reconciliation and isolated Swing/Positional cash ledgers implemented. Remaining: verified current cost schedules, market impact, circuit bands, approved TRI ingestion, market impact, circuit bands, regime reporting and intraday drawdown. |
| TD-017 | Benchmark TRI data | Comparison contract implemented; ingestion not started | Approved source, exact index variant and rights; Nifty 500 TRI primary, Nifty MidSmallcap 400 TRI secondary, Nifty 50 TRI reference |

## P2 — Research and paper-trading workflows

| ID | Work item | Status | Acceptance criteria / notes |
|---|---|---|---|
| TD-019 | Provenance-aware cost-basis observations | Schema merged to Preview; migration 0005 applied to Preview D1 | Immutable source artifacts, unverified AI cost-basis observations and separate provider value observations; CSV workflow is TD-020. |\n| TD-020 | HDFC SKY AI CSV reconciliation | Implementation in progress on Preview branch | Strict CSV parsing, non-persisting preview, exact symbol/quantity matching, exception reporting and explicit confirmation; never overwrite statement/NSE observations. |\n| TD-021 | Provider-neutral Model Gateway | Not started | Explicit providers, routing, timeout, cost, privacy and fallback policies; no LLM in deterministic risk path |
| TD-022 | Chief / Scout research workflow | Not started | Sourced, timestamped research records with reproducible inputs |
| TD-023 | Judge challenge and verdict workflow | Not started | Structured challenge, evidence quality and reject reasons; AI cannot approve its own promotion |
| TD-024 | Research evidence store and reports | Schemas exist; runtime pending | Provenance, immutable versions, source permissions and daily report |
| TD-025 | Paper execution adapter and order lifecycle | Deferred until Investment Desk valuation is accepted | Simulated fills, idempotency, restart safety, order-state audit and explicit simulation labels |
| TD-026 | Separate Swing/Positional paper ledgers | D1 schema, account initialisation API and dashboard integration merged; Preview migration and two-account initialisation verified | Separate capital, cash, positions, risk, P&L and reconciliation; aggregate oversight only |
| TD-027 | Kill switch, alerts and incident runbooks | Versioned pause/kill-switch API and Preview dashboard bootstrap merged; Preview D1 migration verified; operational alerting pending | Tested safe pause, stale-data handling, restart and operator notification |

## P3 — Evidence, operations and later scope

| ID | Work item | Status | Acceptance criteria / notes |
|---|---|---|---|
| TD-030 | Historical backtest evidence programme | Not started | Prefer ≥5 years, ≥100 completed trades where data permits, realistic costs, survivorship/look-ahead controls, regime coverage |
| TD-031 | Out-of-sample and walk-forward evaluation | Not started | ≥30% untouched holdout; no tuning on reserved period; separate in-sample/OOS results |
| TD-032 | Paper-trading evidence programme | Not started | ≥6 calendar months and ≥20 completed trades; extend up to 12 months if sample is insufficient |
| TD-033 | Security, backup and recovery review | Not started | Threat model, access/credential isolation, data retention, backup restore and incident tests |
| TD-034 | Production observability | Not started | Health, freshness, ingestion, reconciliation, risk events and audit status |
| TD-035 | Controlled live pilot assessment | Explicitly unauthorised | Separate future owner decision after legal/regulatory/broker/security review and all evidence gates; not an implementation assumption |

## Completed foundations

- TD-100: GitHub-first project governance and decision records.
- TD-101: Versioned data contracts and validation CI.
- TD-102: HDFC SKY PDF statement importer foundation.
- TD-103: Versioned strategy configuration schema and validator.
- TD-104: Persistent strategy configuration registry.
- TD-105: Deterministic daily market-data and indicator core.
- TD-106: Deterministic daily-bar backtesting foundation.
- TD-107: Cloudflare Pages dashboard foundation.
- TD-108: Market-data source rollout decision recorded.
- TD-109: Project versioning baseline `0.1.0`.

## Backlog rules

1. Keep one accountable work item per independently verifiable outcome.
2. Each item must have observable acceptance criteria.
3. Do not mark work complete because documentation or a stub exists; verify code, tests and deployment where applicable.
4. External licensing, account entitlements and regulatory checks are gates, not assumptions.
5. Changes to owner-approved capital, risk limits, mandates or live-trading authority require explicit owner approval.
6. When priorities change, update this file and the roadmap together.


### TD-009 implementation update — 2026-12-23

- PR #43 merged: generic stored filename; no user-supplied PDF filename is retained.
- PR #44 merged: non-persisting authenticated PDF preview endpoint, owner review page linked from the dashboard, explicit confirmation workflow, preview/import SHA-256 comparison, and server-side Production-host import prohibition.
- CI passed on the final PR #44 head. Actual statement upload, deployed Preview verification and owner review remain pending. No personal holdings have been imported.


### TD-010 update — 2026-12-23

- PR #46 merged into Preview: use `pdfjs-serverless@1.2.3` instead of browser-oriented `pdfjs-dist` to address the Cloudflare Worker `DOMMatrix` runtime failure.
- GitHub contract tests passed. Cloudflare Preview deployment retry remains the required acceptance check; actual statement import is still pending.


### TD-011 update — 2026-12-23

- PR #47 merged into Preview. Dashboard headline value is now statement-backed; cost basis/P&L are not fabricated. Import digest is checked server-side before persistence. Broker instrument names are retained separately from NSE symbols.
- Preview D1 migration 0004 is required before deployment. Re-submit the same PDF to enrich the existing snapshot after migration; no duplicate import.


## V1.0 self-consumption release track (2026-12-23)

Target: production-ready for limited private self-consumption by 2026-12-31; target release tag `v1.0.0` on 2027-01-01. The detailed dated plan and acceptance gates are in [v1.0 Self-Consumption Delivery Plan](roadmap/v1.0-self-consumption-plan.md). This target does not waive any gate.

| ID | Work item | Target | Status |
|---|---|---|---|
| TD-021 | Exact ISIN + quantity HDFC AI CSV reconciliation | Dec 23 | Complete in Preview (PR #53) |
| TD-022 | Read persisted cost basis in portfolio summary and show per-position/aggregate P&L | Dec 23 | Complete in Preview (PR #54); AI cost basis remains unverified |
| TD-023 | Correct System Health truthfulness; show actual capability, version, deployment and data status | Dec 24 | In progress — roadmap and status docs updated; dashboard correction pending |
| TD-024 | Portfolio arithmetic, API and UI regression/edge-case validation | Dec 25 | Planned |
| TD-025 | Market-data source rights/provider decision and daily-refresh mode | Dec 26 | Planned; automatic refresh must not be claimed until operational |
| TD-026 | Market-data adapter, daily ingestion, validation and freshness | Dec 27 | Planned; gated on permission |
| TD-027 | Backtest/RiskWall audit and documented assumptions | Dec 28 | Planned |
| TD-028 | Paper-runtime readiness decision; complete runtime or explicitly exclude/disable | Dec 29 | Planned |
| TD-029 | Security, Access, D1 backup/restore, rollback and runbooks | Dec 30 | Planned |
| TD-030 | Release candidate, smoke tests, version/changelog/tag and owner acceptance | Dec 31 | Planned |
| REL-1.0 | Private self-consumption v1.0.0 release | Jan 1 | Planned |

### Product requirements captured from owner discussion

- HDFC SKY remains broker/statement source; VTR differentiates through independent portfolio intelligence, strategy screening, reproducible backtesting, risk-policy oversight and AI research/explanation.
- Hybrid AI: deterministic code owns market data, indicators, strategy rules, sizing and RiskWall; AI is asynchronous/advisory and evidence-grounded.
- Future AI Copilot: daily briefings, signal explanations, market/news/filing synthesis, portfolio diagnostics, concentration/event alerts and natural-language research queries.
- AI must cite sources, distinguish facts from inference, abstain on missing evidence, and cannot place orders, alter risk limits or promote strategies.
- Separate Investment and Trading ledgers/capital remain mandatory.
- No live trading or broker order integration in v1.0.
- Automated NSE EOD ingestion only after current rights/permissions are confirmed; otherwise explicitly support manual/imported data mode.
- Paper trading is not called operational until order lifecycle, RiskWall integration, idempotency, ledger reconciliation and restart recovery are tested.


### V1.0 execution update — 2026-12-23

To avoid colliding with existing TD work-item identifiers, the dated release milestones use the `REL-0xx` namespace in the v1.0 plan.

- REL-023: roadmap, status and System Health corrections merged (PRs #55 and #56).
- REL-024: portfolio summary regression coverage and a confidence-label correction are in progress. The API no longer reports `statement` confidence when no position has any cost basis. Tests cover AI-imported and statement cost basis, P&L arithmetic, missing market values and incomplete snapshots.
- Preview remains the only target; no Production/D1 changes.


## Release gate follow-ups — 2026-12-24

- **P0 — Finish state-changing API environment isolation:** PR #118 adds strict Preview-only guards for NSE EOD import and paper account/control mutations. Merge only after corrected Contract Tests pass and Preview deployment is verified.
- **P0 — Reconcile Preview D1 migration history:** compare actual schema, indexes and constraints with migration files and establish a safe, owner-approved migration-ledger recovery plan. Do not run migrations or copy data as part of this task.
- **P0 — Branch parity:** latest comparison is 279 commits Preview-only / 59 Production-only from common base `0ba0f35a`. Continue focused promotions only; do not merge either branch wholesale.
- **P1 — Authenticated browser acceptance:** verify the deployed Preview and Production UI, holdings column alignment, AI-derived wording, and API behaviour after successful deployment.


## Production integrity verification follow-up — 2026-12-24

- **Completed:** Production and Preview D1 migration ledgers both record 0001–0006; Production opening portfolio counts and financial reconciliation verified; both D1 foreign-key checks clean; environment-specific paper and market-wide EOD rows remain isolated.
- **P0 — Production application acceptance:** run the authenticated Production portfolio-summary/API smoke test and confirm Access audience configuration through runtime behaviour.
- **P0 — Recovery evidence:** confirm the Production backup export artifact and perform a restore rehearsal before release sign-off.
- **P1 — Branch reconciliation:** current compare is Preview five commits ahead and one behind Production. Review the five Preview-only changed paths and the single Production-only commit individually; do not merge branches wholesale.
- **Next provider milestone (gated):** after Production integrity sign-off, implement Upstox private-use market quotes in Preview. Store intraday observations separately from NSE EOD observations, with provider timestamps, freshness checks, instrument identity mapping and token-expiry handling. Do not store the API token in Git or chat; use Cloudflare secret management.
- **Separate data-rights gate:** do not enable unattended NSE Bhavcopy retrieval until the required permission is confirmed.


### Production recovery deferral and Upstox Phase 1A — 2026-12-24

- **TD-033 / recovery:** Backup configuration is not currently present. Owner explicitly deferred backup setup and restore rehearsal; retain both as backlog work. This is not a blocker for the read-only Upstox Preview workstream. Do not claim backup/restore readiness.
- **TD-010 / Upstox:** Owner approved proceeding after Production authenticated API and portfolio integrity checks passed. First implementation slice is a Preview-only, authenticated, same-origin, read-only LTP endpoint using the free Upstox Analytics Token. No quote persistence, scheduled polling, order API or Production configuration is included in this slice.
- **Data boundary:** Upstox LTP is an intraday observation with retrieval time; it is not an official NSE EOD close. Keep the official NSE final Bhavcopy data immutable and separate. Missing or invalid quote sets fail closed.
- **Credential:** Configure only as Cloudflare Pages Preview secret `UPSTOX_ANALYTICS_TOKEN`; never commit or paste the token into GitHub/chat. Connectivity remains unverified until a real Preview smoke test is run.


### M12 classification-quality implementation update — 2026-12-25

- Preview opening-balance Upstox enrichment completed: 19 ISINs processed, 16 successful Company Profile sector observations and 3 invalid responses (ETF instruments). D1 independently verified 19 instruments, 19 observations, 19 unchanged opening positions and zero transaction rows.
- PR in progress adds migration 0009 for append-only asset-class review evidence and versioned NSE Indices taxonomy structure/node registry.
- Asset class is explicitly separate from company sector. The owner review API records the chosen class, evidence type/reference, reviewer and timestamp; owner-confirmation requires a reason.
- NSE Indices' public four-level structure PDF (July 2023) is documented as a vocabulary/reference, not a company-to-ISIN assignment source. It must not be activated as company classification until an authoritative company mapping and effective date are verified.
- Upstox provider labels remain supplemental only. ETF fund exposure/holdings are not inferred from issuer/company-sector labels.
- No Migration 0009 D1 application or Production operation is included in this PR.


### Core ledger integration — 2026-12-25 update

- **TD-034 — One-time opening-balance ledger seed:** Migration 0012 applied to Preview D1. Owner-approved HDFC snapshot 37cf37e2-a846-4465-9ab7-b3471ed4ddbe imported: 19/19 positions reconciled by exact ISIN, zero mismatches, source artifact/provenance/confidence preserved, no synthetic historical transactions. Duplicate insert rejected; append-only triggers verified. PR #164 merged to Preview with regression tests for weighted-average cost, charges and unknown opening cost.
- **TD-035 — Main Investment Desk ledger integration:** PR #165 merged to Preview (merge commit `d43e48e36eed9a561397abb3b5a0a6fdbc9ca839`). Summary API derives quantities, average cost, invested value and realised/unrealised P&L from opening balances plus transactions; recalculates marked value using current quantities and persisted EOD closes; includes post-opening instruments and fails closed when they lack EOD prices. Contract Tests and Cloudflare Preview deployment passed. Authenticated browser/API smoke acceptance remains outstanding.
- **TD-036 — Transaction correction and corporate-action accounting (later):** Design append-only reversal/adjustment flows for splits, bonuses, rights, dividends and corrections. No silent edits to historical transactions.


## VTR Assets Desk — household wealth architecture (proposed, 2026-12-26)

**Owner direction:** Ravi and Pragati are separate owner records; Ravi is the sole operator. No separate Pragati login or access-control workflow is in scope. Assets may be individually or jointly owned, with explicit shares and consolidated household reporting.

- **ASSET-001 — Shared household asset and valuation foundation (proposed, architecture first):** canonical asset registry, ownership attribution, lifecycle events, append-only valuation observations, source/import provenance, expense history, update cadence and freshness policy. Reuse Cloudflare Pages/Workers/D1 and the existing Investment Desk equity ledger; do not duplicate equity accounting.
- **ASSET-002 — Historical workbook ingestion (proposed):** source-preserving import/review of Jewellery Details.xlsx and Total Cost.xlsx. Preserve sheet/row provenance, original units and values, import batch and exceptions. Do not commit personal workbook data to Git.
- **ASSET-003 — Jewellery inventory (proposed):** item-level gold/silver/diamond inventory; exchanged items excluded from current holdings; purchase cost, market estimate and realisable value remain distinct. Diamond purchase value is not assumed to be current resale value.
- **ASSET-004 — Real Estate register and home cost history (proposed):** property identity and ownership, acquisition/setup cost, capital improvements, recurring maintenance/CAM, electricity bills/consumption, appliances/fittings and supporting documents. Historical TCO is not market value. Appliances/furniture are linked but separately represented to avoid double counting.
- **ASSET-005 — Household valuation and review cadence (proposed):** per-asset/series update policy (event-driven/static, monthly, quarterly/half-yearly, annual, on-demand or approved provider-driven); last observed/reviewed, next due and stale/overdue state. Cadence is not a promise of automation.
- **ASSET-006 — Consolidated household wealth view (proposed):** gross assets, liabilities/net worth, owner/class allocation, liquidity, valuation coverage and stale/unknown totals; separate transaction/cash-flow changes from valuation movement where evidence supports it.
- **ASSET-007 — Wealth Intelligence (later):** read-only AI summaries and explanations grounded in deterministic calculations and source records; no AI mutation authority.

- **ASSET-008 — Sensitive household data protection (proposed, architecture gate):** classify sensitive fields and documents; implement application-layer field/object encryption with envelope key management separate from D1/source control; authenticated encryption, key versioning/rotation/recovery, encrypted backups, least-privilege APIs, no plaintext secrets in logs/exports, environment key isolation and synthetic-only tests. Select and review the key-management approach before any real household data is persisted.

Architecture decision records: [ADR-001 — VTR Assets Desk household wealth architecture](architecture/ADR-001-assets-desk-household-wealth.md), [ADR-002 — Financial account and investment integration boundary](architecture/ADR-002-financial-account-investment-integration.md), and [ADR-003 — Canonical household contribution contract](architecture/ADR-003-canonical-household-contribution-contract.md). All items remain proposed until owner approval; no code or schema work is authorised by the documentation proposal itself.

- **ASSET-009 — Household contribution contract and aggregation rules (proposed):** versioned read-only module contribution contract with stable source/economic identity, owner shares, exact-decimal value observations, provenance, confidence, review state, completeness, freshness, eligibility, currency conversion and reproducible aggregation snapshots. Acceptance includes duplicate prevention, transfer neutrality, class-specific value semantics, stale/unknown handling and reconciliation to the Investment Desk.


## Assets Desk logical model and release synchronisation — 2026-12-26

- **ASSET-010 — Logical entity relationship model (proposed):** ADR-004 defines household/owners/ownership allocations, economic assets, financial-account containers and links, lifecycle events, liabilities, valuation series/observations, expenses, evidence, imports, reviews, household contribution/wealth snapshots, review schedules, audit and encryption metadata. It is a logical model only; no D1 schema or migration is authorised.
- ADR-004 records Preview–Production release controls: promote focused validated batches every 2–3 accepted Preview PRs or weekly; compare branch heads before each promotion; back-port Production hotfixes immediately; pause new feature work when Preview exceeds 10 commits ahead or a weekly window is missed; no wholesale merge, force-push or implicit Production data/configuration change.
- Current measured branch state: Preview is 45 commits ahead of main and 0 behind. Histories are not diverged (main is the merge base), but the promotion backlog is beyond the 10-commit warning threshold. Release triage should precede further feature implementation.


## Preview-to-Production release triage — 2026-12-26

- **REL-TRIAGE-001 — Reduce Preview promotion backlog (P0, proposed):** 45 commits currently unique to Preview; main is the merge base and Preview is 0 commits behind. Follow the batch classification and gates in [release triage](production-readiness/release-triage-2026-12-26.md). First prepare a focused Batch A documentation/status/build-identity reconciliation PR; then Batch B portfolio confidence/concentration. Keep Upstox, ledger migrations and taxonomy out of the first promotion.
- **REL-TRIAGE-002 — Production migration readiness (blocked):** migrations 0007–0012 require independent Production schema/ledger inspection, disposable rehearsal, backup restore evidence, migration order/idempotence checks and explicit owner approval. Do not apply as part of routine code promotion.
- **REL-TRIAGE-003 — Fresh promotion evidence (required per batch):** run Contract Tests, Release Parity, Pages Function tests, verify Preview deployment/smoke, inspect Production diff and deployed SHA, then verify Production deployment and recompare branches. Existing historical PR checks are not a substitute for fresh promotion-PR checks.
