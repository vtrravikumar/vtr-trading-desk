# HDFC SKY Demat Holding Statement Import

**Status:** First read-only PDF adapter; synthetic tests only.
**Parser version:** 1.0.0

## Supported source
The adapter targets the HDFC Securities / HDFC SKY Demat Holding Statement PDF layout observed in the owner's 18-Dec-2026 sample. It extracts the report date, holdings rows and statement total. Client name, postal address, BO ID, DP ID and other account identifiers are not retained.

The table contains company name, ISIN, current/free/frozen quantities, pledge setup, pledged, lock-in, earmarked, pending demat/remat quantities, closing price and value.

## Import behaviour
- Explicit owner-initiated file import only.
- Calculate SHA-256 for provenance; do not commit real statements or personal portfolio data to GitHub.
- Identify securities by ISIN; company name is a source label, not the primary key.
- Preserve every quantity bucket separately.
- Instrument type remains unclassified until resolved against the canonical instrument master.
- Recalculate row market values and compare with the statement total to ₹0.01.
- Missing/unparseable rows, duplicate ISINs and total mismatches require review.
- Even if row values match the statement total, the portfolio remains unreconciled against the broker account until independently verified.
- Statement closing prices are source-reported and do not replace the approved official NSE EOD valuation source.
- No broker API, credentials, write-back or order capability is used.

## Privacy and storage
Do not commit real statements, extracted account identifiers, real holdings or derived personal portfolio data to GitHub. Tests use synthetic fixtures only. Persist source files and parsed snapshots only in an access-controlled private environment when persistence is implemented.

## Use
Install pdfplumber in addition to development dependencies. Call parse_hdfc_holding_statement_pdf(pdf_bytes) from an explicit file-upload workflow, or parse_holding_statement_text(text) for deterministic tests.

This is a format-specific first adapter, not a universal HDFC export parser. Layout changes must fail safely and be covered by synthetic fixtures.

## Production ingestion boundary — required before enabling real imports

The current Preview JSON endpoint is a validation prototype, **not an approved real-statement ingestion path**. It accepts client-supplied parsed rows, source filename and SHA-256 digest; it cannot prove that those rows or digest came from the PDF. Owner authentication and arithmetic reconciliation do not establish document provenance.

The production-safe workflow must:

1. Accept the original PDF as the upload payload over the authenticated same-origin endpoint (not a client-supplied digest alone).
2. Calculate SHA-256 from the received PDF bytes on the trusted side.
3. Extract the PDF text and run the HDFC parser against those extracted bytes in a trusted execution context. Do not accept browser-supplied parsed rows as authoritative.
4. Show a privacy-minimised preview (ISIN, instrument label, quantity buckets, statement price/value) and require explicit owner confirmation before persistence.
5. Persist only the derived holdings, source digest, statement date, parser version, import actor and reconciliation evidence. Do not retain the PDF unless a separate retention decision is made.
6. Keep statement valuation distinct from the latest permitted NSE EOD valuation. A statement's own closing prices must never be presented as current NSE prices.
7. Fail closed on unsupported PDF layouts, duplicate/missing rows, unrecognised instruments or any reconciliation exception.

### Implementation status

- The existing /api/portfolio/import JSON endpoint is a Preview-only prototype and must not be used for a real owner statement.
- The Python parser exists and has synthetic tests, but is not yet connected to a trusted upload/extraction runtime.
- No real holdings have been imported and no personal statement PDF is stored in GitHub.
- Before choosing a PDF extraction runtime, test compatibility and resource limits in Cloudflare Workers/Pages Functions. If a trusted in-Worker parser is not viable, use a separately secured server-side parsing service rather than weakening provenance checks.
