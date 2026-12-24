# Preview / Production Parity Plan

**Audit date:** 2026-12-24  
**Purpose:** establish a safe release sequence for `preview` and `main`. This plan does not merge branches, deploy code, run migrations, or change D1 data.

## Branch snapshot

| Ref | HEAD | Current deployed identity |
|---|---|---|
| `main` | `d8778afb50fbafda6866134359b4f255096a9351` | Cloudflare Pages reports successful Production deployment at this SHA. |
| `preview` | `23a2379aabc3385a88b4d863b07fb82353fd484a` | Cloudflare Pages reports successful branch deployment at this SHA, aliased as `preview.vtr-trading-desk.pages.dev`. |

The common merge base is `0ba0f35a6b6296c880c9c8b64f5229727e226735`. GitHub compare reports **276 commits unique to Preview** and **57 unique to Production**. The comparison API returns only 250 Preview-side commits in one response; paging confirmed all 276. The histories are materially diverged. A blanket merge of either branch would combine a large, mixed feature backlog and is not an acceptable release method.

Cloudflare Pages confirms `main` as the production branch and `trading.vtrrk.in` as the production domain. The latest Preview-branch deployment is available at `preview.vtr-trading-desk.pages.dev`. The Pages project domain list does not include the requested `tradingpreview.vtrrk.in`; that custom hostname and its Access policy need separate verification before it is used as the accepted Preview URL. The current branch deployments do not establish a successful manual smoke test.

## Feature comparison

| Feature / surface | Production (`main`) | Preview | Classification | Release decision |
|---|---|---|---|---|
| Investment Desk read path | Deployed read-only portfolio summary, valuation/P&L display, owner Access boundary | Same summary endpoint source at the current heads; newer dashboard and import workflows | Implemented; Production deployment verified, personal-data acceptance must remain separate | Keep Production read-only. Never copy Preview D1 records. |
| HDFC statement intake | Preview-only write guard uses explicit `APP_ENV === "preview"` | PDF import handler blocks only the exact Production hostname | Security-sensitive; Preview guard is less fail-closed | Port the exact environment guard to Preview first and test missing/unknown/production values. |
| AI cost-basis CSV intake | Preview-only write guard uses explicit `APP_ENV === "preview"` | CSV import handler blocks only the exact Production hostname | Security-sensitive; Preview guard is less fail-closed | Same Preview-first guard and tests. Preserve `provider_ai_analysis` provenance and `unverified` confidence. |
| Access and owner authentication | JWT middleware is identical by blob SHA in both branches. It checks RS256 signature/JWKS, issuer, audience, expiry/not-before, and owner email. | Same implementation | Security-sensitive; code-level parity verified | Preserve and test. Do not use Origin as authentication. Runtime Pages secrets were not read. |
| D1 bindings | `vtr-trading-prod`, distinct database ID | `vtr-trading-preview`, distinct database ID | Data migration required for any schema promotion | Never copy a database. Do not run a migration in this exercise. |
| Migrations 0001–0005 | Production `d1_migrations` records all five files (execution order in the ledger is 0001, 0003, 0004, 0005, 0002). | Expected portfolio and paper tables exist; Preview has no `d1_migrations` table to establish a reliable applied-file ledger. | Migration tracking incomplete in Preview | Reconcile schema and migration records before using Wrangler migration state or promoting further schema. No D1 write without explicit approval. |
| Migration 0006 / market-wide NSE EOD rows | `nse_market_eod_prices` is absent | Table exists in Preview; Preview deployment has market rows | Data migration required; source permission and operation gate applies | Exclude from Production until independently reviewed, permitted, and covered by a reviewed migration PR. Do not copy Preview rows. |
| Paper accounts and controls | Paper schema exists; current Production activation is not authorized by this release | Preview has separate paper accounts and control APIs; no broker order API | Experimental / security-sensitive | Keep Preview-only. Ensure Production APIs cannot initialize or mutate paper state. Do not represent account tables as an active runtime. |
| Backtesting / Risk Wall | Not enabled in Production | Research engine and Risk Wall implementation are in Preview | Experimental research functionality | Exclude from Production until separate validation and promotion approval. |
| Holdings UI | Production currently has an ISIN table column. | Preview removes the column and exposes ISIN on the instrument cell through title and accessible label. | UI parity fix; Production PR #110 is incomplete | Validate a Preview-first implementation including the data-row cell array, tooltip and accessible label before Production promotion. |
| Cost-basis wording | Production release baseline has no equivalent full provenance legend. | Preview legend says “AI-derived · unverified”; row tooltip and aggregate note also display that longer phrase. | UI terminology mismatch | PR #111 changes the legend only. Complete the user-facing label change while keeping internal confidence as `unverified`. |
| CI | Main workflow omits `src/**` and `pyproject.toml` paths and does not run push checks on `preview`; duplicate path entries exist. | Workflow covers `src/**`, `pyproject.toml`, both branches, Python tests and Node 22 Pages tests. | Implemented; CI gap on Production branch | Reconcile workflows with one shared contract. Keep `npm install --ignore-scripts` or an equally safe locked install. Add branch-divergence reporting. |
| Version / deployment identity | Production 1.0 release and actual runtime commit identity are present. | Preview has distinct environment label, build number and runtime commit identity. | Deployed and verified by Pages metadata | Preserve environment-specific labels and actual deployed SHA; do not hard-code a future SHA. |

### Database evidence and limits

Production's migration ledger confirms migrations 0001–0005. Its schema does not contain the Preview-only market-wide EOD table. Preview's schema contains that table but lacks a D1 migration ledger, so table presence is not sufficient evidence that Wrangler will recognise the existing migrations. The D1 review was read-only. One aggregate Production count query was unavailable due a D1 API 404; do not treat the older status-file zero counts as freshly verified. No personal position rows were read or transferred.

## Existing PRs

- **#96** proposes merging `main` into `preview`. GitHub currently reports it not mergeable. It spans the divergent branch histories and must not be merged as a routine synchronization shortcut.
- **#110** targets Production and removes the ISIN header, but its current patch does not remove ISIN from the JavaScript row-cell array. That leaves a header/body column mismatch. Its current Contract Tests run passed; the missing regression coverage means the result is not yet validated.
- **#111** targets Preview and shortens the legend label. Its current Contract Tests run passed, but the row-level tooltip and aggregate cost-basis note retain the longer user-facing wording.
- Other open market-data/provider PRs remain outside this release-parity slice. They are not permission to activate a provider or promote market ingestion.

## Proposed merge sequence and dependencies

1. **Keep the current Production baseline intact.** Do not reset or overwrite `main`; no whole-branch merge or D1 copy.
2. **Preview-first security guard PR.** Change every state-changing PDF, AI CSV, and market-data import endpoint to require exact `APP_ENV === "preview"`. Add tests for preview, production, missing, and unknown values. Keep Access JWT validation and same-origin checks intact. Paper state-changing APIs must also be unavailable outside Preview.
3. **Complete and validate the UI fixes in Preview.** Include the ISIN cell-count/template/JavaScript mapping, instrument-name tooltip and accessible label, all visible AI-derived labels, sorting, P&L formatting, empty states, and the existing provenance metadata. Run static syntax, Node, API, and portfolio regression tests; obtain a successful Preview deployment and manual browser smoke test at the confirmed Preview hostname.
4. **Promote only reviewed code through focused Production PRs.** Port the validated UI and security fixes to `main` without merging the Preview backlog. Do not include migrations 0006 or Preview data. Require Python/Node/API/security checks and review before merge; verify deployment metadata after any approved merge.
5. **Reconcile D1 separately.** Compare schema, indexes, triggers, and migration tracking for the two existing databases. Document the Preview ledger discrepancy and get owner approval before any operation that writes to either database. Preserve all existing Production records.
6. **Add release-parity reporting.** CI should report `main`/ `preview` ahead/behind counts on both branch pushes and relevant PRs, watch `src/**`, `pyproject.toml`, dashboard, Pages Functions, migrations and configuration, and run Python plus Node 22 tests. While the existing backlog is above policy, report the debt without blocking focused remediation PRs. Turn the threshold into a blocking gate after parity debt is reduced.
7. **Validate, merge and deploy in order.** Preview development → automated tests → Preview deployment → manual validation → focused Production PR → review and required checks → Production deployment → verify Cloudflare's successful deployment and actual commit SHA.

## Acceptable divergence policy

After this one-time reconciliation, keep Preview within **20 non-documentation commits and 14 calendar days** of Production for validated, promotion-ready work. Port Production-only security fixes to Preview within one working day. A temporary exception must list the intentionally Preview-only features, reason, owner and next review date; it must never include an unreviewed database migration or personal-data transfer. If the limit is reached, pause new Preview feature work and reduce the promotion backlog. The first parity check is informational because today's 276/57 divergence exceeds the policy; it should become blocking once the exception is retired.

## Approval and deployment boundaries

This plan is documentation only. It makes no code, branch, deployment or D1 change. Production D1 remains untouched. Do not copy the Preview holdings or market rows. Do not enable live trading, paid data services, Production imports, paper execution or backtesting. Revisit this plan after the focused PRs and migration-ledger review.
