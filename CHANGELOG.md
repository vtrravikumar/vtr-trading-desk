# Changelog

All notable project releases are documented here. Versions follow Semantic Versioning (SemVer).

## [Investment Desk 1.0] - 2026-12-24 — Production release

### Added
- Authenticated, read-only Investment Desk portfolio summary with valuation completeness, cost-basis provenance, P&L, allocation and concentration views.
- HDFC Sky PDF statement preview and import endpoints with source fingerprint and reconciliation checks. Production writes remain disabled.
- AI-generated HDFC cost-basis CSV preview and reconciliation; observations remain explicitly unverified and Production writes remain disabled.
- Instrument names and append-only source/cost-basis evidence migrations (0003–0005).
- Read-only EOD marquee API; no automated NSE ingestion or market-data provider is enabled in this release.

### Safety and deployment
- Production dashboard hides Preview-only statement, AI CSV and market-data workflows.
- Paper trading controls are not activated in Production.
- Existing Production D1 data is preserved; no personal holdings were imported or modified.
- Migration 0002–0005 files are included for repository/schema history; these migrations were already applied to Production D1 before this code release.

### Not included
- Automatic NSE data collection, Upstox integration, EOD price import, paper trading runtime, AI Copilot or live broker orders.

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
