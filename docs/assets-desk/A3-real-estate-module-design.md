# A3 — Real Estate module foundation and workbook mapping

- **Status:** Design baseline for owner review
- **Date:** 2026-12-28
- **Scope:** Ozone Greens property record, historical cost and operating-expense model. A schema migration is included in the design PR but is not applied to Production. No Production data write, workbook import or valuation is authorised by this document.
- **Source artifact:** Owner-supplied `Total Cost (3).xlsx`. The workbook itself and its personal/financial contents must not be committed to Git.

## 1. Objective

Add a Real Estate module to the existing VTR Assets Desk. Reuse the existing Cloudflare Pages application, Worker/Pages Functions, D1 database, authentication boundary, encryption services, evidence storage and audit conventions.

The initial property is the owner's existing Ozone Greens apartment in Perumbakkam, Chennai. The first release is a private property register and historical cost/expense ledger. It is not a property marketplace, automated valuation service, loan servicing system or accounting/tax filing product.

## 2. Owner-facing scope

### Property register

One property record with:
- display name and property type;
- full address and unit/door identifiers;
- built-up/carpet/land area where evidenced, with units and source;
- configuration and floor details where evidenced;
- acquisition, agreement, registration and possession dates as distinct nullable facts;
- ownership allocations and effective dates;
- active/disposed lifecycle state;
- source and review status.

Full address, unit identifiers and other precise personal location details are encrypted before D1 persistence. Missing details remain null; they are not inferred from informal context.

### Historical cost ledger

Capture one source-backed record per payment/cost line:
- category and original description;
- cost class: acquisition, statutory/transaction charge, property setup, capital improvement, movable-asset purchase or other;
- amount and currency;
- tax component where the source distinguishes it;
- payment/transaction date, separately from invoice or period dates;
- payment status only when the source explicitly records it;
- invoice/reference metadata in encrypted fields;
- source workbook, sheet, row and import batch;
- review status and exception codes.

The ledger is append-only after acceptance. Corrections use an explicit superseding/correction event; imports must not silently rewrite accepted history.

### Operating expense ledger

Use a common expense model for maintenance/CAM, electricity, water, property tax, insurance, repairs and other ownership costs. Each record may carry:
- category and subcategory;
- expense date or billing period start/end;
- invoice date, due date and payment date as separate fields;
- amount, currency, payment status and one-time/recurring classification;
- meter start/end, consumption quantity and unit for utility bills;
- invoice number, payment reference and notes as encrypted fields;
- evidence links and source provenance.

Do not infer payment status from a date or from the presence of an amount. Unknown remains unknown.

### Evidence

Reuse the existing private evidence document and many-to-many asset evidence link model. A document may support multiple cost/expense records through the property asset relationship. Unlinking evidence removes only the relationship; it must never delete the original object. Keep original filenames and sensitive document metadata encrypted.

### Property overview

The initial overview should show:
- property identity and ownership;
- historical acquisition/setup cost, with category breakdown;
- cumulative operating expenses, with year/category breakdown;
- utility consumption and bill trends where source rows support them;
- outstanding/unpaid/unknown payment states separately;
- reconciliation exceptions and evidence coverage.

**Do not show an estimated property market value in this milestone.** Historical cost is not a market estimate. Valuation and realisable value remain a later, separate feature with dated source/method/confidence.

## 3. Workbook-to-domain mapping

| Workbook sheet | Canonical treatment | Import boundary |
|---|---|---|
| Base Cost | Historical acquisition/setup cost records | Preserve source line description, amount, tax and calculated total as separate source facts where present. Categorise; do not flatten the sheet into one property value. |
| Maintenance | Operating expense records, primarily CAM | Preserve invoice/date/amount/remarks/status as separate fields. Do not use the workbook's total cell as the canonical sum. |
| Electricity | Utility expense records plus meter observations | Preserve each billing period, start/end reading, units consumed, invoice amount, invoice date and paid indicator. Do not derive missing amounts or dates. |
| Utilization | Appliance-use assumptions | Keep outside actual expense and meter ledgers. These are estimates, not evidence of actual consumption. |
| Yearly Summary | Derived/reported reconciliation view | Do not import as additional expenses. Recalculate from accepted electricity bill rows and compare with the workbook summary. |
| TCO | Historical reported summary | Preserve as a reconciliation reference only. Never use as current property value or add it again to the underlying cost rows. |

### Movable assets and double-counting

Base Cost includes furniture and appliances. Preserve their source costs and itemisation, but classify them as movable-asset purchases rather than silently treating them as structural property value.

If/when individual appliances or furniture are registered in the Other Assets module, link the item to the source cost row and property. The historical payment remains one cost fact. A later movable-asset valuation is a separate observation. Do not count an appliance once inside a property estimate and again as a separate asset.

## 4. Logical data model

Use existing `household_assets` as the canonical property identity with `module='real_estate'`. Reuse `asset_ownership_allocations`, `asset_events`, `asset_import_batches`, `asset_import_rows`, `asset_evidence_documents`, `asset_evidence_links` and `asset_audit_events` where their existing contracts fit.

Add module-specific tables only after schema review:

### `real_estate_properties`

One-to-one with `household_assets`:
- property asset ID (PK/FK);
- encrypted display label and full address envelopes;
- non-sensitive property type/configuration codes;
- area values with explicit area type and unit;
- nullable acquisition/agreement/registration/possession dates;
- source and review metadata.

### `real_estate_cost_records`

Append-only source-backed acquisition/setup/improvement cost facts:
- cost record ID and property asset ID;
- category and cost class;
- amount in integer minor units, currency and optional tax amount;
- effective/payment date;
- encrypted original description, invoice/reference and notes;
- source batch/sheet/row and review state;
- supersedes/correction reference where a correction is accepted.

### `real_estate_expenses`

Append-only operating expense facts:
- expense ID and property asset ID;
- category, recurrence type and billing period;
- amount in integer minor units and currency;
- invoice/due/paid dates and payment status;
- optional consumption quantity/unit and meter start/end;
- encrypted invoice/reference and notes;
- source batch/sheet/row, evidence links and review state.

Money is stored as integer minor units for deterministic arithmetic. Do not use binary floating-point for persisted monetary values. Keep original source text in encrypted provenance where the source representation matters.

A dedicated meter table is not required for the initial workbook import if each electricity expense can preserve its two readings and consumption. Revisit a separate meter/reading entity only if multiple meters, sub-metering or non-bill readings are introduced.

## 5. Source reconciliation and review rules

- Import preview must preserve the source sheet and row identity and produce a stable source fingerprint.
- Preserve formula/cached values as source facts, but calculate canonical totals from accepted detail records.
- Report formula totals and detail-row totals separately when they differ.
- Flag missing dates, malformed dates, out-of-order dates, duplicate periods, missing amounts, unknown payment status and meter continuity gaps.
- A year-summary mismatch is a reconciliation exception, not a reason to mutate source rows.
- Do not repair date typos automatically. A proposed correction requires owner review and retains the original value.
- No row with an unresolved identity or ambiguous classification is silently committed as accepted.
- Re-import must be idempotent for the same source fingerprint and mapping version; a changed workbook creates a new preview batch.
- Import preview and review must be possible without Production writes. The existing Production-only operating constraint means no reliance on a usable Preview deployment or database.
- Do not put workbook contents, exact household amounts, addresses, invoice numbers, document names or source-row payloads in Git, CI logs, fixtures or PR descriptions. Tests use synthetic data only.

## 6. Security and privacy

Follow ADR-001 and ADR-005:
- Full address, unit identifiers, personal/ownership details, original descriptions, invoice numbers, payment references, filenames, source-row payloads and free-text notes are encrypted before D1 writes.
- Monetary amounts, dates, periods, quantities, meter readings, currency codes, categories and review states may remain plaintext under the owner's existing data-classification decision.
- Reuse the established AES-256-GCM field-encryption and key-provider implementation with entity/field/environment-bound authenticated context. Do not invent a parallel encryption implementation or key.
- Keep key material outside D1, source control, browser code and logs. Preserve Preview/Production key isolation.
- All APIs require the existing authenticated owner identity and server-side authorisation. Mutations require same-origin/CSRF protections.
- Never log request bodies, decrypted fields, evidence contents or secrets. Audit metadata records opaque IDs, action, result and time only.
- No real workbook row is imported until the schema, encryption coverage, access controls, import idempotency and reconciliation tests pass and the owner explicitly approves the Production import.

## 7. Delivery sequence

1. **A3 design and reconciliation** — document the domain mapping and source exceptions; no runtime/data changes.
2. **A3.1 schema and API foundation** — migration and tests for property identity, cost records, expenses, provenance and evidence association; synthetic fixtures only.
3. **A3.2 property register and detail UI** — read-only list/detail first, then controlled editing.
4. **A3.3 workbook preview importer** — parse all source sheets, classify rows, calculate detail totals and surface exceptions; no commit action initially.
5. **A3.4 reviewed import** — explicit owner review and approval, dry-run/reconciliation, then separately authorised Production import.
6. **A3.5 operating dashboard** — maintenance and electricity history, annual summaries and evidence workflow.
7. **Later** — property valuation observations, liabilities, rental income, tax reporting or deeper movable-asset integration only after separate requirements.

Every implementation PR must preserve existing Jewellery and Investment Desk contracts, pass automated contract/release-parity tests, and deploy to Production only after successful review and CI. No Production data mutation is part of the current design milestone.

## 8. Acceptance criteria for this design milestone

- [ ] Existing household asset and jewellery records remain untouched.
- [ ] The workbook's six sheets have explicit domain treatment.
- [ ] Historical cost, operating expense, consumption assumptions and valuation are separate concepts.
- [ ] Furniture/appliances cannot be double counted as property value and separate assets.
- [ ] Formula/detail discrepancies and malformed/incomplete source rows remain reviewable.
- [ ] No property market value is inferred from TCO.
- [ ] Sensitive fields and evidence follow ADR-005.
- [ ] Import design supports provenance, idempotency, dry-run and explicit Production approval.
- [ ] No real workbook contents or household amounts are committed to Git.
