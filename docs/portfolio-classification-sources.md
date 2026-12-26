# Portfolio classification sources and operating rules

## Asset class is not sector

Asset class describes the instrument held: equity, ETF, REIT, InvIT, debt, other, or unclassified. It must not be inferred from an Upstox company-sector label. Asset-class corrections are recorded in the append-only `portfolio_asset_class_reviews` table with reviewer, evidence type, evidence reference, timestamp and note.

Owner-confirmed classification requires a non-empty explanation. Provider instrument-master evidence and broker-statement descriptions must identify their source. Never turn a missing provider response into an asset-class guess.

## Provider company sector

Upstox Company Profile observations are supplemental provider data. Preserve the provider label exactly, along with response hash, provider endpoint/schema version, retrieval timestamp and outcome. It is not the NSE Indices four-level taxonomy and must not be used as an official NSE sector field.

The three ETF ISINs in the opening HDFC snapshot did not return a usable Company Profile sector. That is expected to be handled by instrument-type evidence and, where applicable, fund/ETF metadata rather than company fundamentals.

## Official NSE Indices industry taxonomy

Approved portfolio concentration taxonomy: NSE Indices Industry Classification, four levels:
1. Macro-Economic Sector
2. Sector
3. Industry
4. Basic Industry

The public structure document currently referenced by this implementation is the July 2023 structure PDF:
https://www.niftyindices.com/docs/default-source/default-document-library/industry-classification/nse-indices_industry-classification-structure-2023-07.pdf

NSE Indices describes the framework as 12 macro-economic sectors, 22 sectors, 59 industries and 197 basic industries:
https://www.niftyindices.com/resources/industry-classification

Migration 0009 provides versioned taxonomy-version and taxonomy-node tables. The July 2023 structure is recorded as a reference source only until its effective status and a company-to-ISIN assignment file are verified. The structure PDF is a vocabulary, not a company mapping. Do not infer a company's four-level assignment from Upstox's sector text, index membership, company name, or sector similarity.

## Sector concentration calculation

- The approved concentration level is NSE Indices level 2, Sector.
- Use the classification effective for the valuation date.
- Keep source version and effective dates.
- Unknown, ambiguous, unmapped or stale classification remains unresolved; never convert it to zero or silently drop it from coverage.
- ETF and InvIT exposures require separate treatment. Do not assign an ETF issuer's sector to the ETF's underlying portfolio. ETF look-through requires constituent holdings and weights, with explicit coverage.
- Do not calculate or publish a verified sector concentration when classification coverage is incomplete or stale.

## Preview/Production gate

All schema and UI changes target Preview first. Migration 0009 is not applied to any D1 database by this PR. No Production code, configuration or database is changed.


## Company-to-ISIN mapping import

Migration 0010 adds append-only `nse_company_industry_assignments`. The Preview-only authenticated import API accepts a CSV-derived JSON payload with:
- taxonomy version ID;
- ISIN;
- four taxonomy node codes (Level 2 Sector required);
- effective-from / optional effective-to;
- source name, source reference and SHA-256 of the exact source file.

The API validates taxonomy codes and parent-child relationships against the selected taxonomy version before writing. Each assignment is stored as `pending_review`; it is not consumed by portfolio concentration calculations until a separate verification/activation workflow exists. Unmatched ISINs are reported, not inserted as new instruments. Assignment records are append-only.

The dashboard page `/nse-classification-import.html` hashes the selected file in-browser and submits the CSV rows. It does not download or invent any company classification data. Only use a source file whose authority, effective date and coverage are known. A taxonomy structure PDF alone is not a company mapping source.

Migration 0010 is Preview-first and must be applied only after the PR passes CI and is merged, with explicit owner approval for Preview D1 schema changes.


## Taxonomy reference import and company mapping review

Migration 0011 adds `nse_company_industry_assignment_reviews`, an append-only review ledger separate from immutable imported assignment records.

Preview page `/nse-taxonomy-admin.html` provides:
- Reference taxonomy CSV import with source URL, source version, SHA-256, optional effective dates, unique codes and immediate-parent validation. Every imported version is stored as `reference_only`; no import can activate a taxonomy.
- Pending company assignment review queue. Verification requires an evidence reference and note; rejection requires a note. Reviewer identity comes from Cloudflare Access.
- Review decisions are appended and do not mutate source assignments.

A verified review is not yet activation. Assignments remain excluded from concentration calculations until a separately tested activation path applies date-effective mappings and validates full taxonomy ancestry. The Unclassified bucket continues to include all otherwise-unmapped exposures.
