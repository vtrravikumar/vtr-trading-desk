# Preview-to-Production release triage — 2026-12-26

- **Status:** Triage assessment; owner approval required before any Production PR/merge/deploy or Production D1 operation.
- **Repository:** vtrravikumar/vtr-trading-desk
- **Branches:** `preview` (integration) → `main` (Production)
- **Scope:** Classify the current Preview-only commit backlog and define safe promotion order. This document does not authorise promotion.

## 1. Verified branch position

GitHub compare `main...preview` reports:

- Production/main head: `4b87d803a2aeefce431bdc68b94d82ba9c1517db`
- Preview head: `a0717cc9de2db7efd2f4ed3f49647fca7465abcf`
- Merge base equals main head.
- Preview is **45 commits ahead, 0 behind**.
- The 45 commits span 2026-12-24 to 2026-12-26.
- Only open PR targeting Preview at triage time: PR #171 (Assets Desk architecture, draft). It is not part of the 45-commit Preview backlog because its head is a separate documentation branch.

This is a linear ahead-only backlog, not divergent branch history. Do not force-push, reset, or merge Preview wholesale.

## 2. Commit/PR inventory and classification

The 45 commits map to these functional groups (some commits are supporting documentation/tests/configuration rather than separate deployable features):

| Group | Preview PRs / commits | Scope | Triage classification | Production decision |
|---|---|---|---|---|
| Build identity and environment labelling | PRs #127–#130 plus Preview-specific Wrangler commit | Deterministic build metadata, published VERSION, validation tests and Preview config | Review for overlap with Production build identity already present in main through PR #131; avoid duplicate promotion | Promote only missing, non-conflicting pieces after diff comparison |
| Production integrity and NSE EOD controls | PRs #132, #134, #137 and related status/docs commits | Production portfolio integrity evidence, owner-confirmed EOD import with default-deny Production gate, Wrangler gate config, backup-recovery deferral record | Mixed: docs and security-sensitive runtime/config | Docs can promote independently; EOD route/gate requires explicit flag/config and API regression review |
| Upstox read-only market data | PRs #133, #144–#148 and #168 | LTP/candles endpoints, validation page, same-origin fix, environment policy and Preview enablement | High-risk environment/provider group; read-only, but credentials, flags, terms and environment separation matter | Keep Preview-only until a separate Production promotion decision; do not copy Preview secret/flag |
| Portfolio confidence and sector coverage | PRs #142–#143 and #159 | Provenance/confidence and classified/unclassified exposure | Code + docs, no schema migration indicated in PR descriptions | Candidate early batch after API/UI tests and Production data compatibility review |
| Instrument master and transaction ledger foundation | PRs #150–#153 | Architecture, migration 0008, instrument/classification observations, transaction journal/API and Investment Ledger UI | Schema + API + UI, Preview-only | Do not promote as one blind bundle; requires schema migration plan and Production read/write policy |
| Opening balance and ledger integration | PRs #154–#156, #163–#167 | Backfill, migration 0012, opening snapshot import, weighted-average replay, main Investment Desk integration, IST date validation | High-impact accounting and data integrity | Candidate only after deterministic regression, authenticated smoke, Production data migration/seed plan and owner approval |
| Classification/taxonomy extensions | PRs #157, #160–#161 | Migration 0009–0011, classification review and taxonomy import | Schema-heavy and explicitly deferred by owner in favour of core Investment Desk | Defer promotion unless a dependency is proven; retain Preview capability |
| Branch reconciliation and release governance | PR #158, #162 and supporting docs | Reconciled Production history into Preview; recorded promotion cadence | Branch history/governance | Already part of Preview history; no standalone Production feature promotion |
| Current status corrections | PR #170 and related docs | System Health truthfulness for NSE EOD and on-demand Upstox LTP | Low-risk docs/UI status | Candidate documentation/UI-only batch after checking environment labels |

## 3. Migration inventory and hard separation

The Preview-only feature set introduces or extends migrations:

- `0007_portfolio_cost_basis_reviews.sql`
- `0008_instruments_classification_transactions.sql`
- `0009_classification_quality_and_nse_taxonomy.sql`
- `0010_nse_company_industry_assignments.sql`
- `0011_nse_assignment_review_workflow.sql`
- `0012_portfolio_opening_balances.sql`

These are not automatically safe to apply to Production because the code exists in Preview. Production D1 must be checked independently for migration ledger, schema compatibility, data shape, backup/restore and rollback strategy. No Production D1 migration or write is authorised by this triage.

The current documented environment state says Production has migrations 0001–0006 and a reconciled 19-position opening portfolio valuation, while Preview has migrations 0001–0012 and the ledger foundation. Treat the six migrations above as a separate database rollout programme, not part of a routine code-only promotion.

## 4. Recommended promotion sequence

### Batch A — Low-risk documentation and truthful status
Candidate: documentation-only changes and PR #170 status correction, plus any genuinely missing build-identity documentation.
- Confirm no Production-specific documentation is misleading.
- Run documentation/link checks if configured.
- Promote via a focused PR to main.
- No D1 operation, secrets, provider activation or data transfer.

### Batch B — Portfolio confidence and concentration
Candidate: PRs #142–#143 and #159, subject to exact file diff and regression evidence.
- Confirm fields are backward compatible with Production schema.
- Verify unknown/unclassified values remain unknown and denominator semantics are unchanged.
- Run Contract Tests, Release Parity, Pages Function tests and Production API/UI smoke after deployment.
- No schema migration expected from these PR descriptions; verify actual changed files before PR creation.

### Batch C — NSE EOD workflow hardening
Candidate: PRs #134/#137 and related controls, only after review of Production default-deny semantics.
- Keep Production import disabled unless separately approved and explicitly enabled.
- Verify owner identity, same-origin/CSRF checks, source digest binding, idempotency and environment targeting.
- Do not change Production flag or write Production D1 during code promotion.

### Batch D — Upstox read-only endpoints
Candidate: PRs #133/#144–#148/#168, held behind a separate owner decision.
- Preserve NSE final Bhavcopy as authoritative EOD.
- Keep LTP/candles separate from official EOD observations.
- Verify provider policy and owner-only display restriction.
- Do not transfer Preview token, enable Production flag or enable scheduled/persistent ingestion.
- Prefer a Production code release with capability disabled by default, followed by a separately approved configuration/secret activation only after smoke acceptance.

### Batch E — Investment ledger and migrations
Candidate: PRs #150–#156 and #163–#167, but split into code compatibility and data rollout.
- First review code/API and migration dependencies as one coherent release candidate.
- Explicitly map migration order 0007–0012 and verify idempotence, foreign keys, indexes and append-only triggers.
- Rehearse on a disposable/sanitised Production-like database.
- Confirm authenticated browser/API acceptance and exact accounting reconciliation.
- Production migration and any opening-balance seed require a separate explicit owner approval and verified backup/restore.
- Do not import Preview D1 data or personal records as a side effect of code deployment.

### Batch F — Classification taxonomy
Candidate: PRs #157/#160/#161; defer because owner direction deprioritised further taxonomy work.
- Do not make this a prerequisite for the core ledger release.
- Keep Unclassified visible and included in concentration denominator as already implemented.
- Revisit only when authoritative company mapping data and a clear value case exist.

## 5. Immediate blockers / evidence gaps

1. **No current production-promotion PR exists for these Preview commits.** PR #171 is documentation architecture targeting Preview, not a promotion PR.
2. Migration 0007–0012 have not been approved for Production rollout by this triage.
3. Preview authenticated acceptance for the latest ledger UI/API was documented as outstanding after PR #165; obtain fresh owner-authenticated smoke evidence before Batch E.
4. Upstox historical-candle live validation and complete quote/freshness semantics were documented as outstanding; no Production activation.
5. The repository's current CI/check state for the merged commits was not independently established by the commit-run lookup in this triage. PR descriptions record expected/passed checks in places, but do not substitute for fresh checks on promotion PRs.
6. Production backup export was reported completed, but restore rehearsal was deferred. A verified restore rehearsal is required before Production schema/data migration.
7. Verify current Cloudflare Production deployment SHA and branch head before every promotion; a Git branch comparison alone does not prove deployed runtime identity.

## 6. Release guardrails

- Preview remains the integration branch; main remains Production.
- Promotion cadence: every 2–3 accepted Preview PRs or weekly, whichever comes first, once gates pass.
- Warning threshold: Preview more than 10 commits ahead. At 45 ahead, no additional net-new feature work until release triage and first safe batch are agreed.
- Promote focused PRs; do not merge the full Preview branch wholesale.
- Keep code promotion separate from D1 migrations/writes, secrets, provider flags, personal-data transfers and scheduled ingestion.
- Production-only hotfixes are back-ported to Preview immediately.
- After each batch, record PR/merge SHA, checks, deployed SHA, smoke evidence, migration status, and new ahead/behind counts.

## 7. Triage outcome

**Recommended first action:** prepare Batch A as a small, code/docs-only Production PR after exact file-level diff review. In parallel, prepare a separate Batch B candidate. Keep Upstox, ledger migrations and taxonomy out of the first promotion.

**Not authorised:** merging PR #171, promoting all 45 commits, applying migrations 0007–0012 to Production, transferring Preview D1 data, changing Production secrets/flags, activating Upstox in Production, or enabling automated market-data ingestion.
