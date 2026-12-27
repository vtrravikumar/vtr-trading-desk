# A1 — Jewellery data foundation and import contract

- **Status:** Design specification for Preview implementation
- **Date:** 2026-12-27
- **Depends on:** ADR-001, ADR-004 and ADR-005
- **Scope:** Jewellery item model, source mapping, import lifecycle and proposed D1 contract. No SQL migration, runtime write, personal-data import or Production change is authorised by this document.

## 1. A1 outcome

Provide a secure, reviewable path to import the existing jewellery workbook into Preview and display item-level gold, silver and diamond holdings. Preserve original source facts and exceptions. The first release is read/display/reconciliation focused; purchase, sale, exchange and valuation editing workflows follow after the foundation is validated.

The jewellery workbook's Summary sheet is a historical household reconciliation snapshot, not a second jewellery asset list. It must not be added to the jewellery item totals. The new Assets Desk homepage will aggregate authoritative module contributions.

## 2. Source workbook mapping

Source workbook: `Jewellery Details.xlsx`.

| Sheet | Treatment | Current holdings? | Notes |
|---|---|---:|---|
| Summary | Historical household reconciliation snapshot | No | Retain dated source totals and categories as a reconciliation artifact; never add it to module assets. |
| Gold | Item-level gold records | Yes, subject to review | Preserve item identity, gross/net weight distinction, purity/karat, purchase details, currency and source row. |
| Silver | Item-level silver records | Yes, subject to review | Preserve weight and purity. Missing purity remains an exception; do not infer it. |
| Diamond | Item-level diamond/jewellery records | Yes, subject to review | Preserve stone carat, colour, clarity, metal setting details and source cost independently. Do not equate purchase cost with current or resale value. |
| Exchanged | Historical exchange records | No | Preserve as lifecycle/history evidence; exclude exchanged-away items from current holdings. |

The workbook contains AED purchase information and a historical AED/INR conversion snapshot. Preserve original currency amount, historic exchange rate and INR equivalent as separate facts. A later current valuation may use a separately dated current exchange rate; it must not rewrite historical cost.

## 3. Canonical item model

Each current physical item has one opaque `asset_id` and one `jewellery_item_id`. Do not use account numbers, certificate numbers, names or source-row text as primary keys.

Common item fields:
- opaque IDs, asset class/subclass and physical/digital classification;
- owner allocation reference;
- item name/description/brand where available;
- current lifecycle status and effective dates;
- source workbook version, sheet and row reference;
- import batch and mapping version;
- review state, quality flags and provenance references.

Gold-specific facts:
- gross item weight and unit;
- net gold weight and unit, nullable when the source does not support it;
- purity/karat as recorded; never silently convert missing or ambiguous purity;
- stone/other-material weight separately where available;
- original purchase amount, currency, purchase date and historical FX rate/INR equivalent.

Silver-specific facts:
- gross/net weight where available;
- recorded fineness/purity, nullable when missing;
- original purchase amount, currency, purchase date and historical FX rate where applicable.

Diamond-specific facts:
- stone carat, colour, clarity, cut/shape and certificate reference where present;
- metal type, metal karat and metal weight separately from stone weight;
- original purchase amount/currency/date and historical FX;
- current appraisal/market estimate and realisable estimate only as separate dated observations with source and confidence.

Digital gold/silver must be represented as financial/provider-held interests, not physical jewellery. It must not be mixed into physical item weights.

## 4. Valuation contract

Historical purchase cost is immutable source/transaction information. Valuation observations are separate append-only records.

- Gold rate observations identify metal, purity basis, currency, unit, source, retrieval timestamp and market date.
- Silver rate observations identify purity/fineness basis, currency, unit, source, retrieval timestamp and market date.
- AED/INR observations are dated and sourced independently.
- A 24K INR-per-gram benchmark may be purity-adjusted only when net gold weight and recorded karat are valid: `net_gold_weight_g × rate_24k_inr_per_g × karat / 24`.
- Silver valuation uses recorded purity/fineness only where supported by the rate source and source record.
- Gross weight must not be used as net gold weight where stones or other materials are included.
- Diamond current market and realisable estimates require appraisal/manual evidence or an explicitly approved methodology. No automatic percentage haircut or purchase-cost proxy.
- Unknown, stale, rejected, missing and zero are separate states. No missing value is converted to zero.
- No commodity source is approved by this contract. Source selection, licensing, freshness thresholds and failure handling are a separate decision.

Every valuation observation stores value, currency, unit/basis, value type (market or realisable), as-of date, observed-at timestamp, source/method, confidence/quality and review state.

## 5. Proposed physical D1 table contract (not a migration)

The following is a logical-to-physical design target. Exact SQL types, indexes, foreign keys, retention and migration ordering must be reviewed before creating migrations.

| Table | Purpose | Key constraints |
|---|---|---|
| `household_assets` | Canonical economic asset identity | Opaque ID; module authority; lifecycle; no duplicate economic identity. |
| `jewellery_items` | Jewellery-specific item attributes | One-to-one with asset; subtype gold/silver/diamond; physical/digital; no conflated weights. |
| `asset_ownership_allocations` | Effective-dated owner shares | Shares total 100% when fully known; unknown remains explicit. |
| `asset_events` | Acquisition, disposal, exchange and correction history | Append-only; exchanged-away items excluded from current holdings. |
| `asset_valuation_series` | Value stream and policy | One value type, currency/unit basis and freshness policy per series. |
| `asset_valuation_observations` | Dated market/realisable values | Append-only; source, confidence and as-of date required. |
| `asset_import_batches` | Workbook import execution | Source fingerprint, mapping version, environment, status and reconciliation totals. |
| `asset_import_rows` | Per-row decisions and exceptions | Sheet/row reference, source fingerprint, mapped asset, review state; raw source payload encrypted. |
| `asset_evidence_documents` | Protected bill/certificate references | Opaque object key; sensitive filename/metadata encrypted; private object storage only. |
| `asset_audit_events` | Security and data-change audit | Append-only; opaque entity IDs; no sensitive values. |
| `asset_encrypted_fields` or equivalent columns | Ciphertext envelope metadata | Ciphertext, nonce, wrapped DEK, algorithm, key version, AAD version; no key material. |

Do not duplicate the Investment Desk's equity tables or transaction ledger. Do not create a separate D1 database.

### Plaintext and encrypted columns

Apply ADR-005 classification. Monetary amounts, quantities, weights, purity, dates and valuation figures may be plaintext. Account/policy/certificate identifiers, precise addresses, personal identifiers, sensitive free text and raw source payloads must be encrypted before D1 writes. Internal IDs must be random opaque identifiers.

If an encrypted identifier needs exact-match lookup, use a separately keyed HMAC blind index with domain separation and explicit normalisation. No plaintext shadow column.

## 6. Import lifecycle and idempotency

1. Upload workbook through an authenticated Preview-only import endpoint.
2. Validate file type, size, workbook structure and expected sheet names before parsing.
3. Parse in memory or protected temporary storage; do not write plaintext workbook data to logs or public storage.
4. Create an import batch with a non-reversible source fingerprint, mapping version and Preview environment identity.
5. Map rows to proposed items. Preserve raw row payload only in encrypted form if retention is approved; otherwise preserve a minimal encrypted source snapshot and row reference.
6. Detect duplicates using stable source identity plus keyed fingerprints. Do not rely on display names or row number alone as global identity.
7. Validate field types, units, dates, currencies, owner allocation and subtype-specific constraints.
8. Emit exceptions for missing purity, missing weight/date, ambiguous gross/net weight, incomplete diamond quality, missing evidence and unrecognised status.
9. Exchanged-away records become historical events and do not enter current holdings.
10. Require owner review of the preview reconciliation before committing item records.
11. Commit import atomically or in a recoverable batch with per-row status; retries must not duplicate assets or valuations.
12. Record actor, action, counts, source fingerprint, mapping version and result in the audit trail without sensitive payload.
13. A corrected workbook is a new import version. Reconcile changes explicitly; do not silently overwrite accepted facts.

## 7. Required reconciliation outputs

Preview must show, before finalising an import:
- source row count and accepted/rejected/needs-review counts by sheet;
- current gold/silver/diamond item counts and totals;
- exchanged historical row count, excluded from current holdings;
- purchase-cost totals by original currency and INR-equivalent basis;
- gold gross and net weight totals separately;
- silver weight totals with missing-purity count;
- diamond stone carat total and metal weight separately where available;
- missing/ambiguous field exceptions;
- source Summary reconciliation differences, clearly labelled as historical workbook snapshot;
- duplicate detection and idempotent retry result.

The import must fail closed if encryption, key access, owner authentication, audit write or batch integrity checks fail.

## 8. UI acceptance

- Jewellery landing page separates Gold, Silver and Diamonds.
- Each item shows a stable display name, owner, recorded quantity/quality, purchase cost and current valuation status.
- Market and realisable estimates are separate, with as-of/source/confidence labels.
- Missing or stale values are visibly unknown/stale, not zero.
- Bills/certificates appear as protected links only after document encryption and authorised retrieval are implemented.
- Exchanged items are visible under history, not current holdings.
- Summary navigation returns to household overview; listed investments remain sourced from the existing Investment Desk.

## 9. A1 exit criteria

- Physical schema and migration reviewed; Preview-only migration tests pass on synthetic data.
- Encryption and key custody meet ADR-005 tests before any real import.
- Import mapping tests cover all five workbook sheets and source anomalies.
- Duplicate and retry tests prove idempotency.
- Reconciliation scorecard matches source counts and independently calculated totals; unresolved differences remain explicit.
- Jewellery UI reads from Preview APIs and displays source/freshness/quality.
- No Production data, schema, keys or imports are changed without separate explicit approval.

## 10. Out of scope for A1

- Real Estate workbook import.
- Household financial account/FD import.
- Live commodity rate provider activation.
- Purchase/sale/exchange user workflows beyond preserving historical source records.
- Automated appraisal or AI-generated valuations.
- Production migrations, keys, imports or deployment configuration changes.
