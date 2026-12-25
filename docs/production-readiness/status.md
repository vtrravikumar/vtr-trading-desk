# Production Readiness Status

**Last reviewed:** 2026-12-25 (after PR #161 and Preview D1 migration 0011)  
**Overall production-readiness estimate:** **~30%**  
**Engineering-foundation estimate:** **~65%**  
**Target scope:** Private self-consumption v1.0 — read-only Investment Desk, research and only those paper capabilities that pass end-to-end validation. No live trading.  
**Production branch:** main  
**Development branch:** preview  
**Requirements checklist:** [checklist.md](checklist.md)

> These percentages are planning estimates, not a formal weighted score or a claim of operational readiness. A feature counts as complete only when implementation and evidence have been verified. The overall estimate is deliberately conservative because data connectivity, paper trading and validation evidence are not yet in place; the backtest Risk Wall does not establish runtime readiness.

## Owner direction and release cadence — 2026-12-25

Core Investment Desk completion is the immediate priority. Further NSE taxonomy work is deferred: taxonomy reference import and mapping review infrastructure are present in Preview, but a complete official company mapping file is not a core blocker. Upstox sector labels may be used as provider-derived metadata with provenance; unresolved instruments remain in the `Unclassified` sector bucket.

Preview is 37 commits ahead of main and 0 behind, with no open PRs at the latest check. The ahead count is a history measure and must not trigger a wholesale merge. Under the owner's standing direction, prepare a small Production code-promotion batch after every 2–3 accepted Preview PRs or weekly, whichever comes first. Each batch requires green tests, Release Parity, Preview smoke evidence, focused Production PR, Production deploy verification and a reconciliation scorecard. Production D1 migrations/writes, personal portfolio data transfers, secrets and provider activation remain separately approval-gated.

## Executive summary

The repository has a meaningful engineering foundation: versioned contracts, portfolio analytics foundations, strategy configuration, deterministic market-data/indicator code, an initial backtesting engine, CI and a deployed static dashboard. However, the system is not yet an end-to-end trading platform.

There is no connected production market-data provider, no paper order-execution engine, no activated/validated strategy and no live order capability. Preview now has a migrated paper schema and two initialised accounts; this is an account/bootstrap foundation, not a running paper-trading engine. A deterministic family Risk Wall, isolated family cash ledgers and provenance-checked TRI comparison contract are implemented in preview; paper-runtime integration and durable persistence are outstanding. Preview now displays the reconciled HDFC statement snapshot and imported AI cost-basis observations; the latter remain unverified. The dashboard's market-data trend/allocation visuals remain illustrative and no automated market-data provider is connected.

## Readiness by area

| Area | Estimate | Current assessment |
|---|---:|---|
| Architecture and engineering foundations | 85% | Core boundaries, contracts, configuration, deterministic foundations and CI exist. Release/operational hardening remains. |
| Investment Desk analytics | 75% | Preview HDFC statement and AI CSV import, ISIN reconciliation, persisted cost-basis read path and P&L display work; automated price feed, ETF look-through and independent full regression remain. |
| Backtesting engine | 70% | R1–R13 merged into preview; explicit calendar, pending-order lifecycle, stale-mark controls, corporate-action contract, family Risk Wall, isolated cash, execution/cost accounting and TRI comparison contract are implemented. Synthetic-only; market impact, circuit bands, regime reporting and approved TRI data remain. |
| Market data and reference data | 10% | Source decisions are documented; no provider feed is connected. |
| Risk Wall | 45% | Approved fixed limits are enforced in the backtester with family isolation and decision snapshots; durable paper-runtime integration, restart-safe persistence and operational override controls remain. |
| Paper trading | 10% | Preview D1 schema, separate accounts, initial funding ledger entries, account summary API and dashboard bootstrap are deployed and verified. Order/fill lifecycle, Risk Wall integration, reconciliation and recovery are not implemented. |
| Strategy validation | 5% | Evidence gates are specified; no approved strategy validation programme has run. |
| Dashboard and user experience | 60% | Preview Investment Desk is connected to reconciled HDFC data and cost-basis observations; illustrative market charts/allocation and stale System Health labels remain. |
| Security and access control | 45% | Cloudflare Access and environment separation are configured; application-level and operational reviews remain. |
| Operations, monitoring and recovery | 20% | Basic CI/deployment foundation exists; monitoring, backup/restore and incident procedures remain. |

**Interpretation:** the overall ~30% is a judgement of end-to-end readiness, not the arithmetic average of the area estimates. The system cannot be considered production-ready while critical dependencies such as market data, risk enforcement and paper execution are absent.

## Current delivery evidence

### Delivered / verified foundations

- Version 0.1.0 baseline, changelog and versioning policy are in the repository.
- GitHub-first development model with main as production and preview as development.
- Responsive static dashboard deployed through Cloudflare Pages.
- Cloudflare Access and separate Preview/Production environments configured by the owner.
- Initial D1 portfolio schema migration applied in both environments by the owner.
- Versioned JSON contracts, synthetic fixtures and validation CI.
- HDFC SKY PDF statement importer with validation and reconciliation checks.
- Strategy configuration schema, validator and persistent registry foundation.
- Deterministic daily-bar market-data model and SMA, Wilder RSI and ATR.
- Initial long-only daily-bar backtesting simulator with execution-cost hooks and performance metrics.
- M1.1 portfolio analytics implementation merged into preview by PR #24. It is not yet in main.

### Investment Desk update — 2026-12-23

- Preview-only authenticated HDFC statement import endpoint committed at `functions/api/portfolio/import.js`.
- Preview JSON prototype validates owner identity, same-origin requests, bounded payloads, statement date/total reconciliation, unique ISINs, quantity buckets and per-position value checks. It does not independently verify the supplied PDF or parse it server-side, so it is not approved for real-statement ingestion.
- Preview CI passed on commit `837ffe771878d6a5e705d3ad43ada43c03d0bb29`: Python contract tests passed; Node Pages Function tests passed. Import validation now supports subsequent statement dates and changing holding counts, with strict calendar-date and value reconciliation checks.
- Test fixture isolation defect fixed; no production changes.
- Owner applied migration `0003_investment_desk_valuation.sql` to `vtr-trading-preview` in eight SQL batches on 2026-12-23. Owner screenshot verified the four tables and eight append-only triggers; the missing price lookup index was subsequently created and verified. Production D1 was not touched.
- Preview D1 now has the schema foundation for immutable HDFC imports, NSE price observations, valuation runs and per-position valuation lines. No personal holdings have been imported yet.
- PR #42 merged into `preview` as `fea5c2b18516ab138def4021e31b6902603aa492`: `/api/portfolio/import` now accepts an authenticated multipart PDF upload, calculates SHA-256 from the received bytes, extracts text server-side with PDF.js, validates statement date/unique ISINs/quantity buckets/position values/statement total, and persists the reconciled snapshot and positions atomically.
- The legacy browser-supplied JSON import path is rejected. PDF bytes and client/account identifiers are not persisted; position records retain only the fields needed for valuation.
- Contract Tests passed on the merged implementation, including a generated real-PDF extraction/import integration test, parser reconciliation tests and negative authentication/origin/invalid-PDF/legacy-JSON cases. GitHub Actions run: https://github.com/vtrravikumar/vtr-trading-desk/actions/runs/51304557967.
- The real 19-holding 18-Dec-2026 owner statement has not yet been imported. The upload UI and owner review/confirmation workflow are still outstanding; parser acceptance on synthetic PDFs is not proof that the owner's exact statement layout has been accepted.
- Next: build the owner-only Preview upload/review UI, test against the actual HDFC statement without storing the PDF in GitHub, then connect canonical ISIN-to-NSE instrument mapping and permitted official EOD price ingestion.

### In progress

- **Backtesting audit and remediation:** PR #23 and follow-ups #33–#35 are merged into preview. R1–R13 cover explicit session calendar, pending-order lifecycle, bounded stale marks, corporate-action contract, deterministic family Risk Wall, execution/cost accounting, isolated family cash and strict TRI comparison and conservative circuit-lock safeguards. Remaining gaps include calibrated market impact/queue modelling, intraday drawdown, regime reporting, approved benchmark data and durable paper-runtime integration.
- **Investment Desk:** analytics foundation is in preview; real data connections, secure ingestion/persistence and real-holdings validation remain.
- **Production-readiness tracking:** this checklist and status tracker establish the baseline for subsequent updates.

### Known constraints

- preview is the development branch; main is production. Do not promote preview work to main without an explicit production promotion decision.
- No market-data provider is connected. Upstox remains gated on current account-level entitlements and written/clear permission for the intended automated private research, historical storage, backtesting and paper-trading use.
- NSE public data terms must not be bypassed for Trading Desk simulation.
- No broker order integration, live order capability or live-trading authority exists.
- Synthetic tests do not establish market-data quality or strategy profitability.
- GitHub Actions is CI, not a permanent 24/7 trading host.

## Production gates

| Gate | Requirement | Status |
|---|---|---|
| Gate 1 — Engineering correctness | Backtesting audit, deterministic lifecycle, corporate actions, stale-data controls and Risk Wall | In progress |
| Gate 2 — Reliable data | Verified providers, data rights, provenance, freshness and reconciliation | Not started |
| Gate 3 — Paper-trading readiness | Paper engine, separate ledgers, risk controls, persistence and recovery | Not started |
| Gate 4 — Evidence and validation | Historical/OOS/walk-forward and required paper-trading evidence | Not started |
| Gate 5 — Operational readiness | Security, monitoring, backups, rollback, runbooks and owner sign-off | Not started |

A gate is not passed based on partial implementation. Each must have testable acceptance evidence.

## Immediate critical path

**Owner-approved priority update (2026-12-25):** Complete the connected, read-only Investment Desk first; defer further NSE taxonomy development. The next user-visible milestone is a correct, reconciled Investment Desk. Paper order execution is deferred until the owner's actual holdings can be reconciled and displayed with latest permitted official NSE closing prices and reliable provenance.

1. Import and reconcile the owner's 18-Dec-2026 HDFC SKY statement (19 holdings) in Preview D1; verify all quantity buckets, ISINs and statement total.
2. Establish the permitted official NSE EOD price ingestion workflow, map all 19 holdings by ISIN, and persist source/date/retrieval/freshness evidence.
3. Replace Investment Desk sample values with actual latest-price valuation, clearly separating market value from cost-basis P&L until purchase costs are reconciled.
4. Complete remaining backtesting evidence gaps: calibrated market impact, circuit-band handling, regime reporting, intraday drawdown and remaining metric/input-hardening findings.
5. Keep paper-runtime integration and durable Risk Wall state deferred until Investment Desk valuation is accepted.
6. Establish approved TRI data ingestion and verify benchmark coverage, source rights and freshness.
7. Verify data-provider permissions and implement approved market/reference data ingestion.
8. Verify licensed market/reference data before paper-runtime work.
9. Build the paper execution engine with separate Swing and Positional ledgers.
10. Connect the dashboard to real, reconciled data and system health.
11. Run historical, out-of-sample and walk-forward validation.
12. Complete the minimum six-month paper-trading evidence programme.
13. Complete security, operations, recovery and formal owner sign-off.

## Update log

| Date | Update | Readiness estimate |
|---|---|---:|
| 2026-12-21 | Initial production-readiness baseline created. M1.1 analytics is in preview; PR #23 R1 verified. | ~30% |
| 2026-12-21 | PR #23 R2 independently reviewed: explicit session calendar and pending-order lifecycle are implemented; Contract Tests run #73 succeeded. R2 awaits PR integration; overall estimate unchanged. | ~30% |
| 2026-12-22 | R5 implements the deterministic fixed-policy Risk Wall in the backtester with Swing/Positional isolation, entry decisions and versioned state snapshots. No paper runtime or durable persistence is claimed; M-02 and other findings remain. | ~30% |
| 2026-12-22 | PRs #33–#35 merged into preview: accounting reconciliation, separate family cash ledgers and strict TRI comparison contract. PR #35 CI: 178 Python and 6 Node tests passed. Checklist updated to 38/127 completed; market-data, paper-runtime and validation gates remain open. Main unchanged. | ~30% |
| 2026-12-23 | Owner applied migration 0003 to Preview D1 in eight batches and verified four tables, two indexes and eight append-only triggers. No holdings imported; trusted PDF ingestion and NSE EOD ingestion remain critical path. Production untouched. | ~30% |

## Update rules

- Update this file after a material implementation, verified test result, merge, provider/permission decision or deployment.
- Update the estimate only when evidence changes; explain meaningful increases or decreases.
- Keep the requirements in checklist.md; do not silently weaken acceptance criteria to improve the percentage.
- Link relevant PRs, commits, CI runs and deployment evidence when recording completion.
- Keep completed, in-progress, blocked and planned work distinct.
- A paper-trading readiness decision does not authorise live trading.


### Cloudflare Access JWT diagnostics (PR #20)

Merged into `main` as `20cbd9e04818f8f7f8abe67840c70b2e1d2f1bc0` and synced into `preview` via PR #32 (`ef3ce3a384e0ea4798057f97b88f163a41276d95`). Failure reason codes are logged server-side only; the API response remains generic and does not expose diagnostic detail. Contract Tests passed on the PR #20 correction before production merge. Preview sync contains the same middleware change.


### Paper-trading D1 schema foundation (R15)

Migration `0002_paper_trading_foundation.sql` defines isolated Swing/Positional accounts, an idempotent append-only cash ledger, orders, fills, positions, versioned Risk Wall snapshots, append-only audit events and a singleton kill-switch/pause control. Constraints enforce valid states, positive quantities/prices, family ownership, JSON validity and foreign-key integrity. SQLite contract tests exercise the migration. Owner confirmed migration 0002 applied to `vtr-trading-preview` and the authenticated summary API returned `status: ready` with two active accounts (Swing and Positional, ₹1,25,000 each), cash balances intact and zero positions. Production D1 was not changed. This verifies schema, bootstrap and read path only; order runtime, fill simulation, paper Risk Wall integration, reconciliation and restart recovery remain outstanding.


### Preview environment verification (2026-12-22)

- Stable Preview hostname `tradingpreview.vtrrk.in` routes to the Preview Pages deployment and is protected by the existing owner-only Cloudflare Access application alongside production.
- Preview `TRADING_DB` binding points to `vtr-trading-preview`; Preview Access variables are explicitly configured for the Pages Preview environment.
- Owner verified migration 0002 in Preview D1 (8 tables plus indexes/triggers).
- Authenticated `/api/paper/summary` returned `status: ready`, `simulationOnly: true`, `liveTradingEnabled: false`; both family accounts active with ₹1,25,000 cash and zero positions.
- Production `main` and `vtr-trading-prod` remain unchanged.
- Temporary client-visible JWT reason diagnostics were reverted; fixed reason codes remain server-side only.


### Investment Desk-first priority (2026-12-22)

The owner requested that the Investment Desk be connected to latest available official NSE stock values before paper-trading work proceeds. The latest available HDFC SKY Demat Holding Statement in the project is dated 18-Dec-2026 and contains 19 holdings with a reported value of ₹2,56,526.04. This is a historical statement valuation, not a current 22-Dec valuation and not a cost-basis statement. The parser foundation exists; secure Preview import, reconciliation, permitted NSE EOD price ingestion and dashboard replacement of sample values are now the P0 critical path. NSE data use must remain within permitted Investment Desk valuation scope; no automated scraping or prohibited simulation use.


### Trusted HDFC PDF ingestion (TD-008 / PR #42)

- Merged into `preview` as `fea5c2b18516ab138def4021e31b6902603aa492`; `main` and Production D1 remain unchanged.
- The server now owns PDF intake, SHA-256 provenance, PDF.js text extraction and statement reconciliation. The old JSON endpoint accepting browser-supplied parsed positions and digest is no longer accepted.
- CI run #178 (push) passed on the final branch head, including the Python contract suite and Node Pages Function suite with an end-to-end generated PDF fixture.
- No actual owner statement has been imported yet. Upload/review UI, exact-statement compatibility validation and the NSE ISIN/price workflow remain open.


### Owner-reviewed HDFC upload workflow (TD-009 / PR #44)

- PR #43 privacy hardening merged into Preview as `b773d71c285b494ec6a3c7be07d10f398bfcbcfd`; uploaded filenames are replaced with a generic value before persistence.
- PR #44 merged into Preview as `561a9382a76ecdf4a8b88470a8f7f4d93ab33a61`.
- Added authenticated, same-origin `POST /api/portfolio/preview`. It parses and reconciles an HDFC PDF in memory and returns statement date, holding count, total, per-holding ISIN/quantity/close/value and server-computed SHA-256. It performs no D1 writes.
- Added the owner review page at `/portfolio-import.html` and linked it from the Investment Desk holdings card. The page displays extracted rows and requires an explicit acknowledgement plus **Confirm import** before re-uploading the exact same browser File object to the persistence endpoint. The import response digest is checked against the reviewed preview digest.
- The import API now rejects requests on the Production hostname, independently of the UI. Production import is disabled at the server boundary.
- Contract Tests passed on the final PR #44 head (GitHub Actions runs #51305193666, #51305229469, #51305248669 and #51305264310). PR #45 then added direct preview-endpoint contract tests plus a Production import-block test; PR #45 merged as `bb45d4cf1135dca3f32926b55de542b4dc4e3f7e`, with CI runs #51305522398 and #51305545568 passing.
- This is a code/CI milestone only. No real owner PDF has been uploaded; no real holdings have been imported; Preview deployment and exact-layout compatibility with the owner's statement still need verification. Production `main` and Production D1 remain unchanged.
- Next: verify the deployed Preview route while authenticated, upload the actual HDFC statement to Preview, inspect every extracted holding and reconciliation result, then explicitly confirm only if the review is correct.


### Cloudflare PDF runtime compatibility (TD-010 / PR #46)

- Cloudflare deployment log showed `DOMMatrix is not defined` while initialising the bundled `pdfjs-dist` runtime, after dependency installation and Worker compilation succeeded.
- Replaced standard PDF.js import with pinned `pdfjs-serverless@1.2.3`, an edge/serverless distribution with Worker-compatible runtime shims.
- PR #46 merged into Preview as `9a5b4a650cb180d5e7c92f881877766f462cd9a1`. GitHub Actions PR validation passed: #51311361583.
- Cloudflare deployment must now be retried to validate actual Pages Function initialisation. Do not treat Node contract tests as proof of a successful Cloudflare deployment.
- Production `main` and Production D1 remain unchanged. No actual HDFC statement uploaded or imported.


### Statement-backed dashboard corrections (TD-011 / PR #47)

- Replaced hardcoded illustrative headline totals with the latest reconciled HDFC statement value. Cost basis and unrealised P&L now display as unavailable because the holding statement does not supply average acquisition cost. Trend and asset allocation remain explicitly illustrative.
- Fixed the confirmation trust boundary: import API now requires the preview SHA-256 and rejects a mismatch before D1 writes. A post-persistence browser digest mismatch can no longer occur.
- Added migration `0004_portfolio_instrument_names.sql`; parser retains HDFC's printed security description separately from the future NSE trading symbol mapping.
- Re-uploading the exact same statement digest enriches instrument descriptions in the existing snapshot rather than creating a duplicate import.
- PR #47 merged into Preview as `5ff577d353565bae019e365b5ac443f64bc13b4a`; CI passed (#51312910916, #51312893406).
- **Preview D1 migration 0004:** owner confirmed the SQL migration has been run. GitHub Preview branch CI passed after merge (#51313034356). Cloudflare Pages deployment/runtime has not yet been independently verified. Next: confirm the new Preview build is live, then upload the same PDF again to enrich the existing 19-position snapshot; no duplicate snapshot should be created.
- No Production D1 migration, no `main` changes, and no Production import.


### HDFC digest mismatch diagnostics (TD-012 / PR #48)

- Owner reported `reviewed_pdf_digest_mismatch` after a successful statement preview. The import API rejects this before D1 writes, so the failed confirmation does not create another snapshot.
- Added browser-side SHA-256 and byte-length verification against the preview response before enabling review confirmation.
- Added safe expected/actual digest prefixes and uploaded byte length to the server mismatch response for diagnosis; full digests and PDF content are not exposed.
- PR #48 merged into Preview as `8cdd617f87dc16754a0f9a1f7dd316850783344c`; GitHub Actions validation passed (#51314627760).
- Next acceptance check: wait for Cloudflare Preview deployment, reload the import page, select the same PDF and run Preview. If browser/server fingerprint check fails, capture its message; if Preview succeeds, confirm and capture any server digest prefixes if mismatch persists.
- No Production changes and no statement data changes in this diagnostic fix.


### HDFC digest root cause fixed (TD-013 / PR #49)

- Confirmed root cause: PDF.js can transfer/detach the input byte buffer while parsing. Preview previously calculated SHA-256 after parsing, resulting in a zero-length buffer and a digest that differed from the browser's original file. This exactly explains the reported 288,780-byte browser file versus zero-byte server buffer.
- Moved Preview SHA-256 calculation and original byte-length capture before PDF parsing. Added explicit API build marker and both multipart file size and captured buffer byte length to the preview response; UI refuses mismatched page/API revisions or byte counts.
- Contract test initially exposed the same buffer detachment (0 versus 935 bytes); fixed ordering and reran successfully.
- PR #49 merged into Preview as `5abf7dec0cea92545642571fca6396f90920be8f`. Validation passed: #51315440157 and #51315428628.
- Awaiting Cloudflare Preview deployment from the merged Preview commit. After deployment, reload the page, select the same PDF and preview; expected API marker is `td013-preview-runtime-identity`, with file and buffer bytes both matching the browser file size. Then confirm to enrich the existing import.
- No Production changes and no statement data writes were made by this fix.


### Broker-neutral portfolio architecture (TD-018)

- Added `docs/architecture/portfolio-data-architecture.md` defining provider adapters, canonical portfolio records, instrument identity resolution, field-level provenance/confidence, reconciliation, immutable observations and read-only permission boundaries.
- HDFC SKY is explicitly the first provider adapter, not the system's canonical model. Future Zerodha/Groww/Upstox adapters must normalize into the same provider-neutral contract; dashboard and core calculations must not contain provider-specific branches.
- HDFC SKY AI portfolio analysis is classified as provider-AI-derived data, not official transaction evidence. Its average price can become an owner-approved candidate cost-basis observation with that provenance retained.
- Backlog TD-018 created. The existing TD-014 identifier is already assigned to deterministic Risk Wall, so AI CSV import will not reuse that ID.
- Next implementation step: define and test the canonical import contract and generic CSV ingestion pipeline, then implement the HDFC SKY AI analysis CSV adapter and review UI on Preview only.


## V1.0 self-consumption plan update — 2026-12-23

The owner set a target of production-ready for limited private self-consumption by 2026-12-31 and a v1.0.0 release on 2027-01-01. This is an aggressive, evidence-gated target. See [dated plan](../roadmap/v1.0-self-consumption-plan.md).

### Newly verified Preview delivery
- TD-021 / PR #53 merged: exact ISIN and quantity matching for HDFC AI CSV reconciliation.
- TD-022 / PR #54 merged: portfolio summary reads persisted cost-basis observations and the Investment Desk displays average cost, invested amount, unrealised P&L and P&L percentage.
- Preview D1 has 19 cost-basis and 19 provider-value observations linked to the 19-position statement snapshot.
- AI-derived cost basis remains unverified. P&L based on it is provisional and must not be presented as broker-confirmed.
- Production remains at 0.1.0; no Production D1 changes.

### Immediate blockers for release
- System Health stale labels were corrected in Preview by PR #56; the deployed screen now distinguishes implemented, unconnected, planned and validation-pending capabilities.
- Automated daily market-data refresh is not implemented. Source rights and provider permission must be confirmed before enabling it.
- Backtesting and paper runtime have material validation and recovery gaps. Paper trading must remain disabled or be explicitly excluded from v1.0 unless end-to-end acceptance tests pass.
- D1 backup/restore, deployment rollback, access/security review and production smoke tests require evidence.

The Dec 31 target does not override these gates. If a mandatory condition is not met, defer the release and keep production on the last verified version.


## Release gate snapshot — 2026-12-24

- Production head/deployment: `b9422994` — Cloudflare deployment succeeded.
- Preview head: `9fde763c` — Cloudflare deployments were still active at last observation; completion and browser acceptance remain pending.
- Branch divergence: 279 Preview-only / 59 Production-only commits from common base `0ba0f35a`. This remains a release blocker for broad promotion; do not merge either branch wholesale.
- Completed focused changes: #110 and #115 merged to Production; #113, #116 and #117 merged to Preview.
- Open security hardening: #118 applies strict Preview-only guards to NSE EOD import and paper account/control mutations. The first test run exposed fixtures missing the Preview environment; fixtures were corrected and the rerun is pending.
- D1 migration history: Production ledger records migrations 0001–0005; Preview ledger discrepancy remains unresolved. No migration or data transfer was performed.

The readiness status must not be raised based on these UI/guard changes alone. Authentication, paper/backtest validation, market-data permissions, data provenance and database migration history remain separate gates.


### Branch reconciliation checkpoint — 2026-12-24 (after PR #120)

- Preview head: `09ff190b0098195e18389f849631bb9dd81457c4`; Production/main head: `b9422994b16f62eabff68e52d3cd2139af599209`.
- GitHub compare (`preview...main`): 59 commits unique to Production and 285 unique to Preview. This is commit-history divergence, not a count of missing features; equivalent code can exist on both branches with different history.
- PR #120 restored the holdings-layout regression test in Preview and was squash-merged. Contract Tests run #405 and Release Parity run #16 completed successfully on the merge commit.
- Dashboard parity audit found the EOD ticker and paper-summary refresh already exist in Preview. Production intentionally suppresses those Preview-only workflows; no wholesale dashboard copy is warranted. Preview retains strict hostname detection and Preview labels, while Production retains its own read-only release messaging and controls.
- Authentication middleware and portfolio summary API are byte-identical across branches. The portfolio import guard files differ in environment-specific denial codes; both remain fail-closed for Production. Wrangler bindings intentionally differ and must not be synchronised.
- PR #96 remains open and unmergeable (59 commits, 26 files). It is not approved for merge because it combines unrelated history and environment-specific files.
- No Production code, Production D1, Preview D1, secrets, or market-data configuration were changed during this pass. No deployment/browser acceptance is claimed from the CI result alone.
- Next: continue file-by-file semantic reconciliation, then plan a separately reviewed Preview-to-Production promotion only after parity and owner acceptance. Do not merge PR #96 as-is.


### Semantic branch-tree audit — 2026-12-24 (Pass 5)

- After PR #121, the branch tree comparison reports only one path present in `main` but absent from `preview`: `tests/production-import-guard.test.mjs`. This is not a missing production feature or endpoint.
- The main-only test is a legacy duplicate. It expects the older `production_import_disabled` error code and tests only production/missing environment values. Preview has the stronger `tests/portfolio-import-environment.test.mjs`, which verifies PDF and AI CSV imports reject production, missing and unknown `APP_ENV`, and verifies the Preview path proceeds to the next expected guard. Both import endpoints fail closed unless `APP_ENV === "preview"`.
- The Preview-only tree contains the newer release-parity workflow, production-readiness docs, market-data import/status endpoints, paper summary/control endpoints, migration 0006, and their contract/integration tests. These are intentionally Preview-side capabilities pending their respective acceptance and permission gates; they are not blindly promoted to Production.
- This establishes semantic source-tree parity for the current Production-only functionality apart from the redundant legacy test. It does not mean Production should receive every Preview-only capability, nor does it eliminate the 59/286 unique commit-history divergence.
- No code or data was changed in this audit. No Preview D1 or Production D1 writes were made.
- Recommendation: do not copy the stale main-only test into Preview; retain the stronger Preview test. Next, review the Preview-only capability set against explicit v1.0 scope and decide what, if anything, is eligible for a small Production promotion after owner acceptance.


### Branch reconciliation checkpoint — 2026-12-24 (Pass 6)

- PR #122 (semantic branch-tree parity audit) was squash-merged into Preview as `38366b21eaba9a3a8cc929a884c9a447787ce83b`.
- Post-merge GitHub compare (`preview...main`): 59 commits unique to Production and 287 unique to Preview. These are commit-history counts, not missing-feature counts.
- The Release Parity workflow completed successfully on the merge commit (run #20). The Cloudflare Pages check also succeeded, but its reported deployment belongs to the `vtr-trading-desk` project branch-preview URL; it does not establish successful deployment or authenticated browser acceptance of the stable `tradingpreview.vtrrk.in` environment.
- PR #96 remains open and unmergeable; it is not an acceptable reconciliation mechanism.
- No Production code, Production D1, Preview D1, secrets, or environment bindings were changed in this pass.
- Next: verify the stable Preview deployment and authenticated read-only smoke tests; then define a narrow v1.0 Production scope and a file-by-file, environment-safe promotion plan. Do not merge Preview wholesale or promote gated market-data/paper runtime capabilities.


### Production portfolio import and data-integrity verification — 2026-12-24

**Result: Production D1 portfolio-data integrity checks passed. Full application/operational sign-off remains open.** This pass was read-only; no D1 writes, migrations, imports, secret changes or deployments were performed.

- Direct Cloudflare D1 inspection confirms both Production and Preview record migrations 0001 through 0006; their migration ledgers match.
- Production contains one HDFC import, one portfolio snapshot, 19 positions, 19 cost-basis observations, 19 provider-value observations, 19 holding-price observations, one valuation and 19 valuation lines.
- The Production HDFC import is matched, with 19 parsed holdings and zero reconciliation difference. The statement-backed snapshot is complete at ₹2,57,780.99.
- The 2026-12-23 NSE valuation is complete: 19/19 priced, zero unresolved positions, ₹2,55,483.89 total market value; the sum of valuation lines independently equals ₹2,55,483.89.
- Imported estimated invested value is ₹2,67,914.90. All 19 cost-basis observations remain unverified and provider-AI-derived; indicative P&L is -₹12,431.01 (-4.64%), not broker-confirmed.
- Production has one source artifact and zero portfolio exceptions. PRAGMA foreign_key_check returned zero rows in both Production and Preview.
- Environment isolation is intact: Production has zero paper accounts and zero market-wide NSE EOD rows; Preview has two paper accounts and 2,817 market-wide EOD rows. Preview retains its 19-position opening portfolio.
- Cloudflare Pages reports successful current deployments: Production f2ca9a56 (APP_ENV=production, Production D1 binding) and Preview 6439dde6 (APP_ENV=preview, Preview D1 binding). Cloudflare Access configuration covers the Production and Preview hostnames and its allow policy is restricted to the owner identity. Middleware validates issuer, expiry, audience, signature and owner email.
- The authenticated Preview dashboard at tradingpreview.vtrrk.in was read in the connected browser and displayed the 19/19 holding valuation and cost-basis coverage. Production's Market Data page loads and its EOD import flow is blocked as designed; a Production authenticated portfolio-summary/API smoke test is still outstanding.
- Owner-reported Production backup export is complete; a restore rehearsal has not been evidenced and remains open.
- GitHub branch comparison is now small and focused: Preview is five commits ahead and one behind Production (five changed paths in the Preview delta), rather than the older large divergence figures recorded above. Do not merge branches wholesale; inspect the five-path delta and the single Production-only commit before any promotion.
- Upstox account and API token are ready per owner update. The token has not been placed in Cloudflare secrets and no Upstox integration is connected yet. Start that work only after the remaining Production application/operational checks are signed off.
- NSE unattended retrieval remains separately gated by the documented data-rights/permission review (PR #87); Upstox does not remove that gate.

**Remaining integrity sign-off items:** authenticated Production dashboard/API smoke test; verify the live Access audience configuration through a successful authenticated API check (secret values are not readable from the Cloudflare settings response); confirm the backup artifact and complete a restore rehearsal; inspect the focused Preview/Production branch delta and record the approved release scope. Overall readiness estimate is unchanged; this data-integrity pass alone does not establish end-to-end production readiness.


### Owner-confirmed NSE final Bhavcopy Preview acceptance — 2026-12-24

**Result: PASS — authenticated owner-confirmed manual NSE EOD import completed in the stable Preview environment.** This is a manual file-upload workflow, not unattended retrieval and not Production enablement.

- PR [#134](https://github.com/vtrravikumar/vtr-trading-desk/pull/134) was squash-merged into `preview` as `6a60d010014374952cb984358284f7a194c19bc9`. It adds owner-gated Production preview/reconciliation and a default-off Production import flag; it does not enable the flag or make any Production changes.
- Contract Tests passed: 89/89; Release Parity passed. The PR-branch Pages deployment and the post-merge stable Preview deployment succeeded. The stable Preview deployment used `APP_ENV=preview` and the Preview D1 binding.
- Owner uploaded the official NSE final Bhavcopy for 2026-12-24, reviewed the matched holdings, checked the explicit owner-confirmation acknowledgement and confirmed the import.
- UI reported 19/19 portfolio holdings matched, 3,728 non-portfolio/exception rows excluded, 19 portfolio prices saved and 2,814 NSE EQ market prices saved.
- Independent read-only Preview D1 verification confirmed 19 `portfolio_price_observations` rows for 2026-12-24 with source `nse_udiff_final_bhavcopy`; 2,814 `nse_market_eod_prices` rows across 2,814 unique ISINs; one `complete` valuation for the session with 19 valued positions, zero unresolved positions and total market value ₹2,54,327.23; and 19 valuation lines.
- Independent read-only Production D1 verification confirmed zero 2026-12-24 portfolio price observations, zero market-wide NSE EOD rows and zero valuation records. Production remains isolated and unchanged by this Preview import.
- This proves the owner-confirmed manual EOD workflow and Preview persistence for the tested session. It does not establish unattended NSE retrieval, data-use permission for automated retrieval, Production import readiness, or the broader Trading Desk/paper-trading readiness.
- Production promotion remains gated on Access audience behaviour verification and a reviewed file-by-file release scope. Backup configuration and restore rehearsal were explicitly deferred by owner on 2026-12-24: backup is not configured; skip restore work for now, retain it in the backlog, and continue. Backup/recovery is not a current Production promotion blocker.
- Current GitHub comparison (`main` → `preview`) reports Preview 8 commits ahead and 1 behind, with 17 changed paths. The delta includes environment-specific UI/build/config changes and the separate Preview Upstox quote endpoint; do not merge branches wholesale. Review exact file semantics and keep Upstox out of the EOD promotion.
- No Production deployment, D1 write/migration, secret change or feature-flag change was performed in this pass. Upstox integration remains deferred until Production integrity sign-off; any later intraday observations must remain separate from official NSE EOD closes.

**Next:** update the release checklist evidence, complete the Access audience behaviour check, and prepare a narrowly scoped Production promotion proposal. Do not enable `ENABLE_PRODUCTION_NSE_EOD_IMPORT` without a separate explicit owner approval.


### Authenticated Production System Health smoke test — 2026-12-25

**Result: PASS — owner-provided screenshot evidence.** The Production dashboard's System Health page shows:
- API health: `Online · vtr-trading-desk-api`.
- Portfolio API: `Connected · complete`.
- Last checked: `25/12/2026, 00:01:23` (as displayed in the screenshot).
- The page explicitly describes the check as a deployed Pages Function and authenticated portfolio endpoint check that does not change portfolio data.

This closes the authenticated Production read-only API smoke-test gate for the observed deployment. It does not verify the Cloudflare Access audience configuration independently or authorize Production NSE import. Backup/recovery remains explicitly deferred by owner (2026-12-24), is a backlog item, and is not a current blocker. The Production dashboard still reports market data provider not connected/no auto refresh; automated daily refresh remains inactive. Production promotion remains gated on Access audience behaviour verification and focused release-diff review. Backup configuration and restore rehearsal are explicitly deferred to the backlog and are not current blockers.


### Owner decision — backup/recovery deferred (2026-12-24)

Owner explicitly confirmed that backup is not configured and directed: skip backup restore for now, keep it in the backlog, revisit later, and continue moving. Therefore backup configuration and restore rehearsal are **deferred backlog work, not Production-readiness blockers**. Do not schedule or perform restore work unless the owner reopens this item. This decision supersedes any checklist/status wording that treats backup verification or restore rehearsal as a release gate.


## Evidence update — 2026-12-25

Production EOD ingestion and valuation have now been verified directly against Production D1 after owner-confirmed import of the 2026-12-24 NSE final Bhavcopy:

- 2,814 unique EQ market rows; 19 portfolio price observations.
- One complete valuation, 19/19 valued lines, zero unresolved positions.
- Valuation header and valuation-line sum both equal ₹254,327.23.
- Latest snapshot exceptions: zero; `PRAGMA foreign_key_check` returned zero rows.
- Production deployment and D1 binding verified. No data writes were made during the integrity checks.

Remaining Investment Desk data-quality gaps: all 19 cost-basis observations are AI-derived and unverified; all 19 portfolio sector fields are null. M1.2 is now the next Preview-first milestone. This evidence update does not change the overall readiness estimate or imply paper/live trading readiness.
