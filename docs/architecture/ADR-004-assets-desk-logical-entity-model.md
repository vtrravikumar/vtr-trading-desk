# ADR-004 — VTR Assets Desk logical entity relationship model

- **Status:** Proposed for owner review
- **Date:** 2026-12-26
- **Depends on:** ADR-001, ADR-002 and ADR-003
- **Scope:** Logical entities, relationships and lifecycle constraints only. This is not a physical D1 schema or migration specification. No runtime, personal-data import or Production change is authorised.

## Context

ADR-001 defines the household wealth architecture, ADR-002 preserves specialist financial and investment ledgers, and ADR-003 defines the read-only Household Contribution contract. The next design step is to identify canonical entities and relationships without prematurely fixing SQL columns or allowing the household layer to duplicate specialist records.

The model must preserve historical facts, support different valuation cadences, represent owner shares, distinguish financial containers from economic assets, and make evidence/review/freshness auditable. It must also support reproducible household snapshots without treating those snapshots as a new editable ledger.

## Decision

Adopt the following logical entity groups. IDs are opaque stable identifiers. Effective dates and recorded timestamps are separate wherever historical state matters. Historical records are append-only unless a specific correction workflow is approved; corrections are represented by superseding records or explicit reversal events.

## Logical entity groups

### Household and ownership

| Entity | Purpose | Key relationships / constraints |
|---|---|---|
| household | One private household aggregation boundary | Owns household owners, canonical asset identities and snapshots |
| household_owner | Ravi and Pragati owner identities | Ravi is the sole operator; owner identity does not imply a login or permission |
| ownership_allocation | Effective-dated owner share for an asset or liability | Many-to-many between owner and economic identity; known shares total exactly 100%; unknown shares remain explicitly unknown; preserve basis and evidence |

### Economic assets and financial containers

| Entity | Purpose | Key relationships / constraints |
|---|---|---|
| household_asset | Canonical identity of one economic asset | Has class, display metadata, lifecycle state and optional source-module authority; not itself a valuation |
| financial_account | Account/container such as bank account, FD/RD account, demat or retirement wrapper | May contain or represent economic assets; container balance must not be added on top of its underlying holdings |
| asset_account_link | Explicit relationship between a financial account and economic assets/holdings | Supports contains, represents, custody_for or statement_reports; effective-dated; used for deduplication |
| asset_event | Append-only lifecycle event such as acquisition, disposal, deposit, withdrawal, maturity, renewal, exchange, improvement or transfer | References asset/account and evidence; event type determines permitted fields; internal transfers are neutral at household level |
| liability | Canonical debt/obligation identity | Separate from assets; may link to property/vehicle or account; never represented as a negative asset value |

A demat account is a container; securities are economic assets. A bank account may itself be the economic cash asset where no separate underlying balance items exist. The relationship and aggregation policy must prevent counting both the container balance and the represented holdings.

### Valuation, expenses and liabilities

| Entity | Purpose | Key relationships / constraints |
|---|---|---|
| valuation_series | Defines a value stream and its policy for an asset or liability | Specifies value type, currency, method, cadence, stale threshold and selection policy |
| valuation_observation | One dated immutable value fact | Belongs to a valuation series; amount is exact decimal; includes as-of, observed-at, source, confidence, review and quality |
| expense_record | One operating or ownership cost | Links to asset/property/account where applicable; period, category, amount, currency and evidence; not a valuation |
| liability_observation | Dated balance/settlement observation for a liability | Same provenance/freshness discipline as asset valuation; distinguishes statement balance, contractual accrued and estimated settlement/realisable amount |

A liability may use the shared valuation-observation concept with record_kind set to liability only if the eventual schema enforces liability-specific value semantics and constraints. The logical model keeps liability identity separate so debt cannot accidentally be classified as an asset.

### Evidence, imports and review

| Entity | Purpose | Key relationships / constraints |
|---|---|---|
| evidence_document | Metadata and protected object reference for a statement, invoice, certificate, appraisal or workbook | File bytes live in private encrypted object storage; sensitive metadata and references protected under ADR-001 |
| source_reference | Structured provenance for manual, provider, statement, broker or workbook source | Captures source kind, locator, retrieved/observed time, source version and confidence |
| import_batch | One controlled import attempt | Records source artifact identity, mapping version, operator, timestamps and aggregate outcome |
| import_row | One source row/item and its mapping/review outcome | Preserves sheet/row or source locator, original units/values, target identity, exception and decision; sensitive values encrypted |
| review_event | Append-only review, reconciliation, rejection or supersession decision | References the reviewed record, reviewer, time, decision, reason and evidence |

Import batches do not replace canonical records. Re-imports must be idempotent or explicitly create a new version; they must not silently overwrite observations. Workbook row provenance remains traceable after mapping.

### Aggregation and operations

| Entity | Purpose | Key relationships / constraints |
|---|---|---|
| household_contribution_snapshot | One immutable published contribution from an authoritative module under ADR-003 | References source module/record/version, canonical economic identity, ownership, value observation and quality/freshness/eligibility |
| household_wealth_snapshot | Reproducible household calculation at a declared cutoff | References exact contribution IDs, policy version, calculation timestamp, reporting currency, totals and coverage/exceptions |
| review_schedule | Expected refresh/review policy for an asset or valuation series | Holds cadence, last observed/reviewed, next due, stale threshold and responsible operator; missed dates create due/stale state, not synthetic observations |
| audit_event | Security-sensitive access or mutation audit metadata | Records actor, action, target opaque ID, timestamp and outcome; never stores plaintext secrets or sensitive payloads |
| encryption_metadata | Non-secret algorithm/key-version/object context | Stores only metadata needed to identify protected ciphertext and key version; key material remains in external managed key custody |

## Relationship overview

```mermaid
erDiagram
  HOUSEHOLD ||--o{ HOUSEHOLD_OWNER : has
  HOUSEHOLD ||--o{ HOUSEHOLD_ASSET : registers
  HOUSEHOLD ||--o{ LIABILITY : tracks
  HOUSEHOLD_OWNER ||--o{ OWNERSHIP_ALLOCATION : receives
  HOUSEHOLD_ASSET ||--o{ OWNERSHIP_ALLOCATION : allocated
  LIABILITY ||--o{ OWNERSHIP_ALLOCATION : allocated
  HOUSEHOLD_ASSET ||--o{ ASSET_EVENT : lifecycle
  FINANCIAL_ACCOUNT ||--o{ ASSET_ACCOUNT_LINK : container
  HOUSEHOLD_ASSET ||--o{ ASSET_ACCOUNT_LINK : represented
  HOUSEHOLD_ASSET ||--o{ VALUATION_SERIES : valued_by
  LIABILITY ||--o{ VALUATION_SERIES : balanced_by
  VALUATION_SERIES ||--o{ VALUATION_OBSERVATION : records
  HOUSEHOLD_ASSET ||--o{ EXPENSE_RECORD : incurs
  LIABILITY ||--o{ EXPENSE_RECORD : incurs
  EVIDENCE_DOCUMENT ||--o{ SOURCE_REFERENCE : supports
  IMPORT_BATCH ||--o{ IMPORT_ROW : contains
  IMPORT_ROW }o--o| HOUSEHOLD_ASSET : maps_to
  IMPORT_ROW }o--o| LIABILITY : maps_to
  HOUSEHOLD_ASSET ||--o{ REVIEW_EVENT : reviewed_by
  VALUATION_OBSERVATION ||--o{ REVIEW_EVENT : reviewed_by
  HOUSEHOLD ||--o{ HOUSEHOLD_WEALTH_SNAPSHOT : calculates
  HOUSEHOLD_WEALTH_SNAPSHOT ||--|{ HOUSEHOLD_CONTRIBUTION_SNAPSHOT : includes
  HOUSEHOLD_ASSET ||--o{ HOUSEHOLD_CONTRIBUTION_SNAPSHOT : identifies
```

The diagram is conceptual. It does not prescribe table names, foreign-key implementation, cardinality exceptions or storage layout beyond the constraints stated in this ADR.

## Source-of-truth and module boundaries

- Investment Desk remains authoritative for listed-equity instruments, opening balances, transactions, cost basis and portfolio valuations. Household contributions reference its stable source records and do not clone its ledger.
- Financial accounts and other asset classes may be managed by Assets Desk until a specialist module is introduced. Once a specialist module becomes authoritative, household aggregation consumes its contribution contract.
- A source module may contribute multiple value types or dated observations for one economic asset. Household aggregation chooses one eligible observation according to the value-type and freshness policy; it does not sum duplicates.
- Paper accounts, simulated positions, unexecuted orders and research-only records are excluded from real household wealth.
- Documents are evidence, not assets or valuations. Expense records are costs, not asset values. A property and its linked furniture/appliances remain separate economic identities.

## Lifecycle and integrity rules

1. Create a canonical economic identity before attaching ownership, events or valuations; preserve external/source IDs separately.
2. Ownership allocations are effective-dated. Historical ownership changes do not rewrite earlier snapshots.
3. Events and valuation observations are append-only. Corrections are new records with explicit supersession/reversal linkage.
4. A valuation series has one declared value type and currency basis; incompatible types are not mixed.
5. Unknown, zero, partial, stale, rejected and excluded are distinct states.
6. Source evidence and mapping decisions remain traceable to the exact source row/document version.
7. Household snapshots are immutable projections with reproducible inputs and policy version, not a second source ledger.
8. Internal transfers, account wrapper/holding relationships, asset exchanges and ownership changes must not inflate consolidated wealth.
9. Sensitive fields and evidence objects follow ADR-001 encryption, environment isolation, access, backup and audit requirements.
10. No D1 migration or schema implementation begins until the logical model, contribution schema and encryption/key-management design are approved.

## Preview–Production release synchronisation

Architecture work must not create an ever-growing, unreviewed release gap. The current operating model is Preview-first with regular controlled Production promotion:

- Keep Preview as the integration branch and main as Production.
- Promote small, validated Preview batches to main through focused PRs. Do not wait for the Assets Desk architecture or implementation programme to finish before promoting unrelated accepted Trading Desk work.
- Target a Production promotion after every 2–3 accepted Preview PRs or weekly, whichever comes first, subject to release gates.
- Before each promotion, compare branch heads and inspect the exact commits/files. Never merge the full Preview branch wholesale while it contains unrelated or environment-specific work.
- Keep feature branches short-lived and based on the current Preview head. Rebase/refresh or recreate a branch when Preview has moved materially; do not stack long-lived branches.
- After a Production promotion, verify deployment and run a fresh branch comparison. Record ahead/behind counts and the promoted SHA in the status tracker.
- Any Production-only hotfix must be back-ported to Preview immediately before further feature work.
- If Preview is more than 10 commits ahead of main, or more than one weekly promotion window is missed, pause net-new feature work and make reconciliation/release triage the next engineering task. This is a warning threshold, not permission to bypass testing.
- If branch histories diverge, resolve by reviewing the merge base and commit/file-level differences. Do not force-push, reset or wholesale merge either branch as a shortcut.
- Production migrations, D1 writes, secrets, personal-data transfers and provider activation remain separately gated by explicit approval. Code promotion does not imply data or configuration promotion.

The branch gap is measured by Git commit ancestry, not by raw feature count. A Preview branch 45 commits ahead and zero behind means main is an ancestor and the histories are not diverged, but it still represents a large unpromoted batch requiring controlled triage.

## Consequences

- The logical model has a clear separation between household identity, financial containers, economic assets, liabilities, evidence, events, valuations and projections.
- Historical records and ownership changes can be represented without rewriting prior state.
- The model supports auditability and source reconciliation, but requires explicit policies for deduplication, value selection and data retention.
- Release synchronisation becomes a standing engineering control with an objective warning threshold.
- Physical D1 schema design, machine-readable contribution schema, key-management selection and implementation remain separate approval gates.

## Acceptance gates

- Owner reviews the entity groups, relationships and lifecycle constraints.
- Machine-readable ADR-003 contract schema is specified and validated.
- Entity-level uniqueness, ownership-share, append-only and deduplication constraints are testable.
- Source adapters and reproducible household snapshot acceptance tests are defined.
- Encryption/key-management design is reviewed before any sensitive real data is stored.
- Preview synthetic tests and deployment checks pass before any code promotion.
- Branch comparison and Production release reconciliation are recorded for each promotion.
