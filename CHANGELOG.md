# Changelog

All notable project releases are documented here. Versions follow Semantic Versioning (SemVer).

## [Unreleased]

### Fixed
- REL-038: Scope NSE Bhavcopy duplicate detection to ISIN + series and flag an ISIN appearing in multiple series as ambiguous during portfolio reconciliation.

### Added
- REL-037: Add a separate append-only store for all unique NSE CM equity (`EQ`) EOD prices and expand Investment Desk marquee to the market-wide equity universe, highlighting owned holdings. The data remains manually imported and owner-confirmed; no automatic feed or non-EQ instruments are included.

### Fixed
- TD-013 compute the HDFC PDF SHA-256 and capture byte length before PDF.js parsing, because the parser may transfer/detach the supplied buffer; add Preview API build identity and byte-count checks.

### Fixed
- TD-012 add browser/server PDF byte-length and SHA-256 cross-checks plus safe digest-prefix diagnostics for HDFC confirmation mismatches; retain server-side rejection before persistence.

### Fixed
- TD-011 replace illustrative headline portfolio totals with reconciled statement value; make cost basis and P&L explicitly unavailable until acquisition-cost data exists.
- TD-011 validate the preview SHA-256 inside the import API before any database write, and enrich existing identical imports with broker instrument descriptions rather than duplicating them.

### Added
- TD-011 migration 0004 stores the instrument description printed on the HDFC statement separately from the NSE trading symbol.

### Added
- TD-008 authenticated server-side HDFC PDF upload, SHA-256 provenance, PDF.js extraction, reconciliation and privacy-minimised atomic import in Preview (PR #42).
- TD-009 authenticated non-persisting HDFC PDF preview, owner review page, explicit import confirmation and dashboard entry point (PR #44).
- TD-009a generated-PDF contract tests for preview reconciliation, privacy-minimised output, authentication/origin controls and Production import prohibition (PR #45).
- TD-010 replace browser-oriented `pdfjs-dist` with pinned `pdfjs-serverless` 1.2.3 for Cloudflare Workers compatibility (PR #46).

### Security
- Removed trust in browser-supplied statement rows and source digest; legacy JSON import requests are rejected.
- Replaced uploaded PDF filenames with a generic stored filename (PR #43).
- Disabled portfolio imports at the server boundary on the Production hostname.

## [0.1.0] - 2026-12-21

First versioned baseline.

### Included
- Cloudflare Pages dashboard with Investment Desk, Trading Desk and System Health views.
- Cloudflare Access-protected application deployment and separate Preview/Production environments.
- D1 database foundation and initial portfolio snapshot, position and exception tables.
- Deterministic daily market-data and indicator core.
- Deterministic daily-bar backtesting foundation.
- Versioned strategy configuration schema and persistent configuration registry.
- Initial project governance, data-source and risk-policy decisions.

### Limitations
- Dashboard portfolio figures remain illustrative until authenticated portfolio ingestion is connected.
- No live market-data feed, broker order integration or live trading.
- Portfolio analytics and risk-engine integration remain under development.

## Build identity convention

- Every deployed environment displays its environment name, semantic version, and the first seven characters of the actual deployed Git commit SHA in the dashboard footer.
- The SHA is supplied at runtime by Cloudflare Pages (`CF_PAGES_COMMIT_SHA`); it is never hard-coded to a branch's latest or a future commit.
- Format: `PREVIEW · v1.0.0 · <short-commit-sha>` or `PRODUCTION · v1.0.0 · <short-commit-sha>`.
- Preview and Production may show different SHAs. The displayed SHA must identify the exact source commit used by that environment's deployed Pages build.


### Release gate work — 2026-12-24
- Merged #110 to Production: aligned holdings table and accessible ISIN labels.
- Merged #115 to Production: corrected Python contract-test workflow path filters.
- Merged #113 to Preview: fail-closed environment guard for persisted portfolio imports.
- Merged #116 to Preview: concise AI-derived cost-basis wording; internal provenance remains unchanged.
- Merged #117 to Preview: informational branch divergence monitor.
- PR #118 is pending: strict Preview-only guards for NSE EOD import and paper account/control mutations, with environment-boundary regression tests.
