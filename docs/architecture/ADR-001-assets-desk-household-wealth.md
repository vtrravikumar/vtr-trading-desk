# ADR-001 — VTR Assets Desk household wealth architecture

- **Status:** Proposed for owner review
- **Date:** 2026-12-26
- **Scope:** Architecture and roadmap only; no runtime or database implementation authorised by this record.

## Context

The existing VTR Trading Desk is evolving toward a private household asset register and consolidated wealth view. The owner has supplied two historical workbooks: jewellery inventory and current-house total cost/maintenance/electricity records. The platform must preserve those historical facts while supporting asset classes whose values update at different intervals. It must not imply that every asset has a continuously refreshed market price.

The current equities module already has its own instrument, opening-balance, transaction and valuation model. It must remain authoritative for equity accounting rather than being duplicated in a second household ledger.

## Decision

Adopt **VTR Assets Desk** as the umbrella private household wealth application. The existing Investment Desk and Trading Desk remain modules. Add household-level asset registry, ownership attribution, valuation history, operating-cost history and consolidated reporting.

### Household and operator model

- Create two owner records: Ravi and Pragati.
- Ravi is the sole system operator and manages all records.
- No separate Pragati login, role, permissions workflow or access boundary is required in the current scope.
- Each asset is attributed to Ravi, Pragati or both, with an explicit ownership share where joint.
- Consolidated household reporting includes each asset once. Ownership views allocate value according to recorded shares.
- Internal ownership transfers do not create or destroy consolidated household wealth.

### Canonical asset and valuation model

Keep these concepts separate:
1. **Asset identity:** the thing owned (property, FD, jewellery item, bank account, equity position, etc.).
2. **Transactions/events:** acquisition, disposal, deposit, withdrawal, maturity, renewal, exchange, improvement and other lifecycle events.
3. **Valuation observations:** dated estimates or market observations; these do not create transactions.
4. **Operating expenses:** recurring or one-time costs associated with owning/using an asset.
5. **Evidence/provenance:** source workbook, statement, invoice, certificate, provider, manual entry, retrieval date, confidence and review status.

Valuations are append-only observations. A correction or refresh creates a new observation; it does not overwrite history. The latest eligible observation is selected for a current summary using an explicit freshness policy. If no eligible observation exists, value is unknown, not zero. Every displayed value carries an as-of date, source/method and confidence/quality state.

Maintain at least three distinct monetary measures where applicable:
- acquisition / historical cost;
- estimated current market value;
- estimated realisable / exit value.

Never substitute one for another. Household net worth uses the selected current-value policy, with unvalued assets and coverage shown separately. Do not silently treat purchase cost as current market value.

### Update cadence and valuation policy

Each asset or valuation series has a configurable update policy:
- **Static / event-driven:** update only when a material event occurs or owner supplies new evidence (e.g. one-time historical fit-out cost, purchase cost, certificate details).
- **Monthly:** refresh on a monthly schedule or when a new statement/bill is available (e.g. bank balances, monthly operating expenses where supported).
- **Quarterly / half-yearly:** optional cadence for assets where a periodic review is useful.
- **Annual:** owner review or annual source refresh (e.g. property estimate, insurance/policy review).
- **On-demand:** owner-triggered refresh or valuation.
- **Provider-driven:** only where an approved source, permissions, timestamps and failure handling exist (e.g. market-priced securities; metal rates if a suitable source is approved).

Cadence is metadata and a reminder/expected-refresh policy, not a promise of automated ingestion. Track last observed date, last reviewed date, next review due date, refresh method, staleness threshold and responsible operator. A missed refresh marks the observation stale/overdue; it must not fabricate a new value.

### Historical workbook ingestion

Imports are source-preserving and reviewable. Store original source reference, sheet, row/item identity, original values and units, import batch, import timestamp, mapping version and exceptions. Do not commit personal workbook contents or household records to Git.

**Jewellery workbook**
- Import current gold, silver and diamond items at item level where workbook detail supports it.
- Preserve purchase details and original weights/purity/carat/quality fields.
- Treat exchanged items as historical events/records, not current holdings; avoid double counting.
- Gold/silver values use dated purity/weight-based observations where inputs are valid.
- Diamond purchase cost is not a verified current or resale value. Keep diamond stone, metal and any appraisal/realisable estimates distinct.

**Current-house cost workbook**
- Treat Base Cost as historical acquisition/setup expenditure with source categories retained.
- Treat Maintenance as operating expense history; distinguish recurring CAM from one-off charges.
- Treat Electricity as bill-period expense and consumption history. Preserve meter readings, units, dates and amounts.
- Treat Utilization as estimated appliance-use assumptions, not actual meter readings or bills.
- Treat Yearly Summary as derived/reported historical aggregation and reconcile it against underlying bills where possible.
- Treat TCO as a historical cost summary, not property market valuation.
- Preserve source anomalies and incomplete rows as exceptions for owner review; do not silently correct dates or infer missing amounts.

### Real Estate module

The Real Estate tab is a property register plus cost-of-ownership history. It contains:
- property identity, address, area/configuration, purchase/possession dates and ownership;
- acquisition and setup costs;
- capital improvements and linked movable assets;
- recurring maintenance/CAM, electricity and other operating expenses;
- dated current property valuation and optional realisable estimate;
- property liabilities/loan balances when supplied;
- supporting documents and data-quality exceptions.

Appliances and furniture may be linked to a property but remain separate movable assets to avoid counting them as both property value and household assets. Their original cost is retained; current value is not assumed equal to purchase cost.

### Consolidated wealth calculation

The household summary aggregates eligible latest valuations across asset classes and subtracts recorded liabilities. It also shows:
- total gross assets and net worth;
- allocation by asset class and owner;
- liquid / near-liquid / illiquid classification;
- valuation coverage and stale/unknown value totals;
- last-updated and next-review information;
- historical changes separated, where evidence permits, into transactions/cash flows and valuation movement.

Avoid double counting: a bank transfer between owned accounts, an internal owner transfer, an asset exchange and a linked appliance must not inflate total wealth. Trading paper capital and simulated positions remain outside real household assets. Equity positions are aggregated from the existing Investment Desk output, not duplicated into a second equity ledger.

### Architecture and technology

Reuse the existing Cloudflare Pages + Workers + D1 platform and owner-only access boundary. Add shared household services and module-specific APIs. Use D1 for canonical asset metadata, ownership, events, expense entries, valuation observations, import batches and audit metadata. Store documents in an appropriate private object store with references/metadata in D1; never put sensitive documents or contents in Git. Preserve environment isolation and do not transfer personal data from Preview to Production without explicit approval.

AI is read-only and explanatory. Deterministic code performs arithmetic, freshness selection, aggregation, reconciliation and net-worth calculations. AI may explain trends, highlight stale valuations and answer questions from stored evidence, but cannot change assets, transactions, ownership or valuations.

## Consequences

- Historical data can be retained without pretending that every figure is current.
- Assets with different update frequencies can contribute to one consolidated view with visible freshness and confidence.
- The architecture requires a clear valuation-selection policy and explicit treatment of unknown/stale values.
- Import pipelines need review and exception handling rather than direct blind ingestion.
- The household layer must reference existing equity outputs rather than fork equity accounting.
- Initial implementation is broader than a dashboard: source history, cadence and reconciliation are first-class requirements.

## Proposed implementation sequence

1. Finalise this ADR and shared data contracts.
2. Design asset registry, owner attribution, append-only valuation observations, lifecycle events, expense history, source/import provenance and review cadence.
3. Build household overview and data-quality/freshness views.
4. Import jewellery history and validate reconciliation.
5. Build Real Estate register and import current-house cost, maintenance and electricity history.
6. Add financial assets (cash, FDs, insurance and retirement assets).
7. Add property valuation/liability workflows and historical net-worth snapshots.
8. Add read-only Wealth Intelligence after the data foundation is reliable.

## Acceptance gates before implementation

- Owner approves the data model and update-cadence semantics.
- Every asset class has a defined current-value selection method and unknown/stale behaviour.
- Historical workbook mapping and exception report are reviewed before persistence.
- Duplicate prevention and no-double-counting rules are testable.
- Household aggregation reconciles to module totals.
- No Production schema, personal-data transfer or provider activation without separate explicit approval.
