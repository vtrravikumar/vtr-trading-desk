# Preview / Production Parity Plan

**Audit date:** 2026-12-24
**Purpose:** establish a safe release sequence for `preview` and `main`. This plan does not merge branches, deploy code, run migrations, or change D1 data.

## Branch snapshot

| Ref | HEAD | Current deployed identity |
|---|---|---|
| `main` | `d8778afb50fbafda6866134359b4f255096a9351` | Cloudflare Pages reports successful Production deployment at this SHA. |
| `preview` | `23a2379aabc3385a88b4d863b07fb82353fd484a` | Cloudflare Pages reports successful branch deployment at this SHA, aliased as `preview.vtr-trading-desk.pages.dev`. |

The common merge base is `0ba0f35a6b6296c880c9c8b64f5229727e226735`. GitHub compare reports **276 commits unique to Preview** and **57 unique to Production**. The comparison API returns only 250 Preview-side commits in one response; paging confirmed all 276. The histories are materially diverged. A blanket merge of either branch would combine a large, mixed feature backlog and is not an acceptable release method.

Cloudflare Pages confirms `main` as the production branch and `trading.vtrrk.in` as the production domain. Browser review on 2026-12-24 confirmed that `tradingpreview.vtrrk.in` loads the Preview application and displays footer SHA `23a2379`. The Cloudflare project domain listing checked during the audit did not include that custom hostname, so the UI is reachable but the control-plane domain mapping still needs reconciliation. PR-specific Pages deployments remain behind Cloudflare Access and were not manually reviewed.

## Feature comparison

| Feature / surface | Production (`main`) | Preview | Classification | Release decision |
|---|---|---|---|---|
| Investment Desk read path | Deployed read-only portfolio summary, valuation/P&L display, owner Access boundary | Same summary endpoint source at the current heads; newer dashboard and import workflows | Implemented; Production deployment verified, personal-data acceptance must remain separate | Keep Production read-only. Never copy Preview D1 records. |
| HDFC statement intake | Preview-only write guard uses explicit `APP_ENV === "preview"` | PR #113 changes the PDF import handler to require exact `APP_ENV === "preview"`; Contract Tests pass on the latest head | Security-sensitive; Preview change is awaiting review/merge | Keep the Preview-first guard and tests; inspect paper/market-data write APIs separately. |
| AI cost-basis CSV intake | Preview-only write guard uses explicit `APP_ENV === "preview"` | CSV import handler blocks only the exact Production hostname | Security-sensitive; Preview guard is less fail-closed | Same Preview-first guard and tests. Preserve `provider_ai_analysis` provenance and `unverified` confidence. |
| Access and owner authentication | JWT middleware is identical by blob SHA in both branches. It checks RS256 signature/JWKS, issuer, audience, expiry/not-before, and owner email. | Same implementation | Security-sensitive; code-level parity verified | Preserve and test. Do not use Origin as authentication. Runtime Pages secrets were not read. |
| D1 bindings | `vtr-trading-prod`, distinct database ID | `vtr-trading-preview`, distinct database ID | Data migration required for any schema promotion | Never copy a database. Do not run a migration in this exercise. |
| Migrations 0001–0005 | Production `d1_migrations` records all five files (execution order in the ledger is 0001, 0003, 0004, 0005, 0002). | Expected portfolio and paper tables exist; Preview has no `d1_migrations` table to establish a reliable applied-file ledger. | Migration tracking incomplete in Preview | Reconcile schema and migration records before using Wrangler migration state or promoting further schema. No D1 write without explicit approval. |
| Migration 0006 / market-wide NSE EOD rows | `nse_market_eod_prices` is absent | Table exists in Preview; Preview deployment has market rows | Data migration required; source permission and operation gate applies | Exclude from Production until independently reviewed, permitted, and covered by a reviewed migration PR. Do not copy Preview rows. |
| Paper accounts and controls | Paper schema exists; current Production activation is not authorized by this release | Preview has separate paper accounts and control APIs; no broker order API | Experimental / security-sensitive | Keep Preview-only. Ensure Production APIs cannot initialize or mutate paper state. Do not represent account tables as an active runtime. |
| Backtesting / Risk Wall | Not enabled in Production | Research engine and Risk Wall implementation are in Preview | Experimental research functionality | Exclude from Production until separate validation and promotion approval. |
| Holdings UI | PR #110 removes the standalone ISIN column, retains ISIN in title and accessible label, and aligns the eight-cell rows. | Preview removes the column and exposes ISIN on the instrument cell through title and accessible label. | Focused UI fix; automated tests pass | Review and validate the Production PR before any merge. Its branch deployment is Access-protected, so visual smoke testing is not yet complete. |
| Cost-basis wording | PR #110 uses concise “AI-derived” for visible legend and row tooltip while retaining internal `unverified` confidence. | PR #111 shortens visible AI-derived labels while retaining internal `unverified` confidence. | Automated label/layout tests pass for PR #110; visual smoke test pending | Preserve provenance distinctions and inspect visible labels in the authenticated Preview and Production UI. |
| CI | PR #115 adds `src/**` and `pyproject.toml` to push and pull-request triggers and removes duplicate push paths; Contract Tests pass on the PR. | Existing workflow covers `src/**`, `pyproject.toml`, Python tests and Node 22 Pages tests. PR #114 adds an informational branch divergence report; latest run #2 passed and reports 276/57. | Focused PRs open; divergence warning remains expected | Keep the check informational while reconciling the initial backlog, then make the policy blocking after the exception is retired. |
| Version / deployment identity | Production 1.0 release and actual runtime commit identity are present. | Preview has distinct environment label, build number and runtime commit identity. | Deployed and verified by Pages metadata | Preserve environment-specific labels and actual deployed SHA; do not hard-code a future SHA. |

### Database evidence and limits

Production's migration ledger confirms migrations 0001–0005. Its schema does not contain the Preview-only market-wide EOD table. Preview's schema contains that table but lacks a D1 migration ledger, so table presence is not sufficient evidence that Wrangler will recognise the existing migrations. The D1 review was read-only. One aggregate Production count query was unavailable due a D1 API 404; do not treat the older status-file zero counts as freshly verified. No personal position rows were read or transferred.

## Existing PRs

- **#96** proposes merging `main` into `preview`. GitHub currently reports it not mergeable. It spans the divergent branch histories and must not be merged as a routine synchronization shortcut.
- **#110** targets Production with aligned eight-cell rows, ISIN tooltip/accessibility metadata and concise provenance labels. Contract Tests run #388 passed and its Cloudflare branch deployment succeeded. Manual UI review remains blocked by Cloudflare Access; keep the PR open for owner review.
- **#111** targets Preview with concise AI-derived user-facing labels; its Contract Tests run passed. Preserve internal `unverified` confidence.
- **#114** adds a Preview-first branch divergence report; run #2 passed with the expected 276/57 counts and a warning above policy.
- **#115** targets Production and adds the missing Python source/config path filters; Contract Tests run #396 passed. It is workflow-only and remains unmerged.
- Other open market-data/provider PRs remain outside this release-parity slice. They are not permission to activate a provider or promote market ingestion.

## Proposed merge sequence and dependencies

1. **Keep the current Production baseline intact.** Do not reset or overwrite `main`; no whole-branch merge or D1 copy.
2. **Preview-first import security PR.** PR #113 requires exact `APP_ENV === "preview"` for both persisted PDF and AI CSV portfolio import handlers and tests production/missing/unknown values. Its latest Contract Tests pass. Before considering the security surface complete, separately inspect market-data import and paper state-changing APIs; keep Access JWT validation and same-origin checks intact.
3. **Complete and validate the UI fixes in Preview.** Include the ISIN cell-count/template/JavaScript mapping, instrument-name tooltip and accessible label, all visible AI-derived labels, sorting, P&L formatting, empty states, and the existing provenance metadata. Run static syntax, Node, API, and portfolio regression tests; obtain a successful Preview deployment and manual browser smoke test at the confirmed Preview hostname.
4. **Promote only reviewed code through focused Production PRs.** Port the validated UI and security fixes to `main` without merging the Preview backlog. Do not include migrations 0006 or Preview data. Require Python/Node/API/security checks and review before merge; verify deployment metadata after any approved merge.
5. **Reconcile D1 separately.** Compare schema, indexes, triggers, and migration tracking for the two existing databases. Document the Preview ledger discrepancy and get owner approval before any operation that writes to either database. Preserve all existing Production records.
6. **Add release-parity reporting.** PR #114 implements an informational `main`/`preview` ahead/behind report on branch pushes, PRs, weekdays and manual dispatch; its latest run reports the expected 276/57 counts. PR #115 repairs Production Contract Tests path filters for `src/**` and `pyproject.toml`. While the existing backlog is above policy, report debt without blocking focused remediation PRs. Turn the threshold into a blocking gate after parity debt is reduced.
7. **Validate, merge and deploy in order.** Preview development → automated tests → Preview deployment → manual validation → focused Production PR → review and required checks → Production deployment → verify Cloudflare's successful deployment and actual commit SHA.

## Acceptable divergence policy

After this one-time reconciliation, keep Preview within **20 non-documentation commits and 14 calendar days** of Production for validated, promotion-ready work. Port Production-only security fixes to Preview within one working day. A temporary exception must list the intentionally Preview-only features, reason, owner and next review date; it must never include an unreviewed database migration or personal-data transfer. If the limit is reached, pause new Preview feature work and reduce the promotion backlog. The first parity check is informational because today's 276/57 divergence exceeds the policy; it should become blocking once the exception is retired.

## Approval and deployment boundaries

This plan is documentation only. It makes no code, branch, deployment or D1 change. Production D1 remains untouched. Do not copy the Preview holdings or market rows. Do not enable live trading, paid data services, Production imports, paper execution or backtesting. Revisit this plan after the focused PRs and migration-ledger review.
