# VTR Trading Desk — Project Status

**Last updated:** 2026-12-26 (Preview transaction-date fix and Upstox live-quote verification)  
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

## Owner direction — core Investment Desk first (2026-12-25)

Further NSE taxonomy development is deferred. The four-level taxonomy import and append-only company-mapping review infrastructure remain available in Preview, but they are not a release blocker. Use Upstox provider-sector metadata as a practical optional source when adding or editing an instrument; retain provenance and leave unresolved items in `Unclassified`.

The active next engineering work is the core Investment Desk: connect the one-time HDFC opening snapshot to the append-only transaction ledger, then derive holdings, cost basis and realised/unrealised P&L consistently; continue authoritative permitted NSE EOD valuation and freshness, portfolio reconciliation, concentration calculations, and a truthful data-quality experience. Paper execution remains paused until the read-only Investment Desk is accepted.

**Branch state at this update:** `preview` is 37 commits ahead of `main` and 0 commits behind; no open PRs. This is commit-history distance, not a count of unreconciled features. The branches must be reconciled through focused batches, not a wholesale merge.

**Production cadence:** promote small, tested code-only batches after every 2–3 accepted Preview PRs or weekly, whichever comes first. Each batch requires focused scope, green Contract Tests and Release Parity, Preview deployment/smoke acceptance, a Production PR, Production deployment verification and a reconciliation scorecard. The owner has authorised this regular code-promotion cadence. Production D1 migrations/writes, secrets, provider activation and portfolio data transfers remain separately gated by explicit approval.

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

## Update discipline

After each milestone, update this file, [the dated v1.0 plan](roadmap/v1.0-self-consumption-plan.md), [BACKLOG.md](BACKLOG.md), and the production-readiness tracker with PR/commit, tests and deployment evidence. Mark work complete only after verification. Keep Preview and Production release identity distinct.


## Release gate update — 2026-12-24

- Current branch heads: Production `b9422994`; Preview `9fde763c`. GitHub reports 279 commits unique to Preview and 59 unique to Production from common base `0ba0f35a`. The histories remain materially diverged; no whole-branch merge is approved.
- Merged to Preview: PR #113 (exact Preview-only guards for PDF and AI CSV imports), PR #116 (concise AI-derived labels), and PR #117 (informational branch divergence monitor).
- Merged to Production: PR #110 (eight-column holdings layout and ISIN accessibility) and PR #115 (Python contract-test path filters).
- Cloudflare confirms Production deployment of `b9422994` succeeded. Preview deployments for `a450e8c0` and `9fde763c` were active at the latest check; verify completion before manual acceptance.
- Independent code review found the NSE EOD import and paper account/control POST routes still lacked an exact Preview-only environment guard. PR #118 merged to Preview after its corrected Contract Tests passed; it adds `APP_ENV === "preview"` guards and regression coverage.
- Preview D1 migration-ledger discrepancy remains unresolved. No migrations, D1 writes, portfolio imports, or data transfers were performed during this release-gate work.
- Production remains read-only for personal portfolio data. No live trading, paper execution, or backtesting is enabled in Production.

**Gate:** pause further feature work and Production feature promotion until PR #118 passes, Preview deployment and browser checks complete, and the Preview D1 migration history is independently reconciled under explicit approval.


## Production portfolio integrity verification — 2026-12-24

Production D1 has now been directly inspected after the opening portfolio transfer. Migrations 0001–0006 are recorded in both environments. Production contains the one opening HDFC import, one 19-position snapshot, 19 cost-basis observations, 19 provider-value observations, 19 holding-price observations, one valuation and 19 valuation lines. The statement import is matched with zero difference; the statement value is ₹2,57,780.99. The 2026-12-23 NSE valuation is ₹2,55,483.89 and its 19 lines reconcile exactly. Estimated invested value is ₹2,67,914.90; all 19 cost-basis records remain unverified and AI-derived, so the -₹12,431.01 (-4.64%) P&L is indicative only.

Both D1 databases return zero rows from PRAGMA foreign_key_check. Environment isolation remains intact: Production has no paper accounts or market-wide EOD rows; Preview retains its two paper accounts and 2,817 market-wide EOD rows. Current Pages deployments succeeded on Production commit f2ca9a56 and Preview commit 6439dde6, each with the expected environment and D1 binding. The authenticated Preview dashboard is confirmed accessible and displays the reconciled portfolio.

**Production integrity is not yet fully signed off.** Remaining items are an authenticated Production portfolio API smoke test, confirmation of the live Access audience via API behaviour, and a Production backup restore rehearsal. The owner reports the backup export itself completed. No D1 writes or deployments were made during this verification.

The Upstox account and API token are now ready, but no credential has been stored in Cloudflare and no provider integration is connected. Upstox integration is the next workstream after Production integrity sign-off. NSE final Bhavcopy remains the authoritative EOD source; Upstox will be a separate intraday/live-price layer and must never overwrite official EOD closes. Automated NSE retrieval remains subject to its separate permission gate.


## Production EOD milestone — 2026-12-25

- Production D1 binding corrected to the verified `vtr-trading-prod` UUID `8f0f3a7c-d88e-4b97-a8b6-083d38074dd7` via PR #141; Preview binding remains `7ee5a7f0-15f8-4cc4-a0a8-c80328d92012`.
- Cloudflare Pages Production deployment `47b6b253` succeeded on commit `4b87d803` and serves `trading.vtrrk.in`.
- Owner-confirmed final NSE Bhavcopy for 2026-12-24 saved in Production. D1 read-only verification confirmed 2,814 unique EQ market rows, 19 portfolio price observations, one complete valuation, 19/19 valued lines, zero unresolved positions, zero latest-snapshot exceptions and no foreign-key violations.
- Stored valuation total `₹254,327.23` matches the sum of its 19 valuation lines. Source is `nse_udiff_final_bhavcopy`.
- Cost basis remains 19/19 `provider_ai_analysis / unverified` observations. Sector is null for all 19 positions. These are the next data-quality work items; no Production data was modified during verification.
- This confirms the first Production EOD end-to-end milestone. It does not certify broker-verified cost basis, sector coverage, automated daily retrieval, or trading/paper-runtime readiness.


## TD-034 / TD-035 — Portfolio ledger delivery update — 2026-12-25

- Preview D1 migration 0012 is applied and verified. The owner-approved HDFC snapshot dated 2026-12-23 was imported as 19 append-only opening balances, with exact ISIN matches and zero reconciliation mismatches.
- All 19 opening balances preserve `provider_ai_analysis` provenance, `unverified` confidence and the original source artifact. The original snapshot is unchanged; no historical transactions were fabricated.
- Duplicate snapshot/instrument insertion was rejected by the database uniqueness constraint. Both append-only update/delete triggers are present.
- PR #164 merged to Preview: weighted-average replay keeps unknown opening cost basis unknown and does not fabricate realised P&L. Regression tests cover weighted-average buys/sells and transaction charges.
- PR #165 merged to Preview as `d43e48e36eed9a561397abb3b5a0a6fdbc9ca839`: the main Investment Desk derives current quantity, average cost, invested value, realised P&L and unrealised P&L from opening balances plus subsequent transactions. Market value is recalculated from current ledger quantity and the latest persisted EOD close; post-opening instruments without an EOD price remain visible as unvalued and fail closed on portfolio completeness.
- GitHub Contract Tests and Cloudflare Pages deployment succeeded for PR #165 and the merged Preview branch. Preview D1 was independently rechecked after merge: 19 opening balances, 19 instruments, zero transaction rows, unchanged source snapshot.
- Authenticated browser/API acceptance of the deployed Investment Desk remains outstanding. No Production code, D1, secrets, or deployments were changed.


## Preview transaction ledger and Upstox verification — 2026-12-26

- PR #167 merged to Preview as `81e6a09dbc521c4d21d5cdba28549b3a3b226611`. Contract Tests and Release Parity both passed; Cloudflare Preview deployment `de069a91-de99-4b1e-a92c-9b75b7ec2ae5` succeeded. The transaction API now requires an explicit timezone and compares opening-balance boundaries using the IST calendar date. No D1 schema or portfolio data changed.
- Owner-authenticated Preview dashboard displays the 2,814-instrument NSE EQ EOD market watch and 18 live Upstox holding quotes. This confirms a live LTP request path in Preview, not a scheduled feed or persistent intraday history.
- Preview code includes `GET /api/market-data/quotes` (Upstox LTP V3) and `GET /api/market-data/candles` (historical daily candles), both read-only and authenticated. Quote refresh is on dashboard load and explicit manual refresh; no periodic polling or intraday quote persistence is implemented.
- Upstox's current published API Usage Policy allows private personal retrieval, long-term storage, research/backtesting and virtual paper trading, but prohibits displaying Upstox data to other users or redistribution. Keep the Trading Desk owner-only behind Cloudflare Access. The Analytics Token is read-only and documented as long-lived; no order API integration is in scope.
- Production remains unchanged. Upstox code is not yet promoted to `main`; Production token/flag activation remains a separate owner-controlled step. Historical-candle live smoke test, complete quote coverage review, freshness/health semantics and owner acceptance remain before promotion.


## VTR Assets Desk architecture proposal — 2026-12-26

The owner has directed that the product architecture expand to **VTR Assets Desk**, with the current Investment and Trading desks retained as modules. Ravi and Pragati are separate owner records; Ravi is the sole operator, with no separate Pragati login/access workflow in current scope. Individual/joint ownership attribution and consolidated household reporting are required.

The primary architecture requirement is preservation and ongoing use of historical asset data. Each asset/valuation series must declare an update policy (event-driven/static, monthly, quarterly/half-yearly, annual, on-demand or approved provider-driven), last observed/reviewed date, next review due date and stale/overdue state. A cadence is not an automation guarantee. Historical acquisition cost, current market estimate and realisable value must remain distinct. Valuations are dated observations, not transactions; missing/stale values remain unknown and visible.

The Jewellery Details workbook is proposed as the source for item-level precious-metal and diamond inventory. The Total Cost workbook is proposed as the historical current-house acquisition/setup, maintenance/CAM, electricity and appliance-utilisation source. TCO is historical expenditure, not property market value. Workbook anomalies/incomplete periods require review; no silent corrections. Furniture/appliances are linked to the property but separately represented to avoid double counting. Existing equity accounting remains authoritative and is aggregated rather than duplicated.

Formal proposal: [ADR-001 — VTR Assets Desk household wealth architecture](architecture/ADR-001-assets-desk-household-wealth.md). This is documentation-only architecture planning. No code, D1 schema, personal-data import, provider activation or Production change was performed or authorised.

Sensitive-data requirement added to ADR-001: classify household data and apply application-layer field/object encryption for sensitive values and documents, with envelope key management separate from D1/source control, key rotation/recovery, encrypted backups, plaintext/log/export controls and Preview/Production key isolation. This is a pre-implementation security gate; the key-management service and detailed cryptographic design remain to be selected and reviewed. No real household data has been imported into the new Assets Desk model.


## Household contribution contract proposal — 2026-12-26

ADR-003 now defines a versioned, read-only Household Contribution contract for consolidating assets and liabilities from authoritative modules. It specifies stable source and economic identities, owner shares, exact-decimal value observations, provenance, confidence/review/completeness, freshness, eligibility, liquidity, currency conversion and reproducible household snapshots.

The contract preserves the Investment Desk as the equity accounting authority and prohibits duplicate counting of account wrappers, underlying securities, mirrored provider records and retirement account/component totals. It defines transfer neutrality, distinct financial value types, stale/unknown handling, asynchronous as-of disclosure and a deterministic acceptance-test catalogue.

Formal proposal: [ADR-003 — Canonical household contribution contract](architecture/ADR-003-canonical-household-contribution-contract.md), alongside ADR-001 and ADR-002. Documentation only; no runtime/schema/migration, personal data, provider or Production changes. Owner approval and machine-readable schema design remain outstanding.


## Assets Desk logical model and release synchronisation — 2026-12-26

ADR-004 adds the proposed logical entity relationship model for VTR Assets Desk. It separates household owners and effective-dated ownership allocations, economic assets, financial-account containers, lifecycle events, liabilities, valuation series/observations, expenses, evidence/import/review records, household contribution and wealth snapshots, review schedules, audit events and encryption metadata. It remains architecture-only; no physical schema, D1 migration, runtime, personal-data import or Production change is authorised.

**Current verified branch comparison:** GitHub reports Preview is **45 commits ahead of main and 0 commits behind**. The common/merge-base commit is 4b87d803a2aeefce431bdc68b94d82ba9c1517db, which is also the current main head. This is not a diverged-history conflict, but it is a substantial unpromoted Preview batch. Earlier status entries reporting 37 commits ahead are historical and superseded by this comparison.

**Release control:** ADR-004 establishes a warning threshold of 10 Preview-ahead commits. At 45 ahead, pause net-new feature work and make release triage the next engineering task. Review the 45 commits by focused, safe promotion batches; do not merge Preview wholesale. Promote after every 2–3 accepted Preview PRs or weekly, subject to CI, Release Parity, Preview deployment/smoke checks and Production approval. Record the new branch comparison after each promotion. Back-port Production-only hotfixes immediately. Production D1 migrations/writes, secrets, personal-data transfers and provider activation remain separately gated.


## Preview-to-Production release triage — 2026-12-26

A repository-level triage of the 45 commits unique to Preview has been recorded in [release-triage-2026-12-26.md](production-readiness/release-triage-2026-12-26.md). The gap is linear (Preview 45 ahead, 0 behind; main is merge base), not divergent. The commits are grouped into build identity/environment labelling, Production EOD controls, Upstox read-only market data, portfolio confidence/concentration, instrument/transaction ledger, opening-balance/ledger integration, taxonomy and status/governance.

**Recommended order:** Batch A low-risk documentation/status/build-identity reconciliation; Batch B portfolio confidence and concentration; Batch C NSE EOD default-deny workflow controls; Batch D Upstox read-only code with Production capability disabled; Batch E investment ledger code plus a separately gated migrations 0007–0012/data rollout; Batch F taxonomy deferred in accordance with owner priority. This is a proposed sequence, not Production approval.

**Hard gates:** no wholesale Preview merge; no Production D1 migrations/writes or Preview data transfer; no secrets/flag/provider activation; no automated ingestion. Latest ledger UI/API authenticated smoke acceptance, Upstox historical-candle validation, current CI evidence, and backup restore rehearsal must be addressed at the relevant batch gates. The GitHub workflow-run lookup did not independently establish current checks for the sampled merged commits; fresh checks are required on each promotion PR.

**Triage outcome:** prepare Batch A as a focused code/docs-only Production PR after exact file-level review. Keep Upstox, ledger migrations and taxonomy out of the first promotion. No Production PR or deployment was created during triage.


## Owner-confirmed Assets Desk valuation policy — 2026-12-27

The owner confirmed that VTR Assets Desk should maintain both estimated current market value and estimated realisable/liquidation value for each asset category wherever a defensible basis exists, in addition to historical acquisition cost. These are separate dated observations with independent source/method, confidence and freshness. Where a defensible realisable estimate is unavailable (notably some diamonds), show unknown/not assessed rather than zero or a fabricated discount. The consolidated dashboard should expose market-estimated and conservative realisable net-worth views with separate valuation coverage and unknown totals. Class-specific methods remain an architecture/design task; no implementation or personal-data import is authorised by this decision.
