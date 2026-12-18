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
