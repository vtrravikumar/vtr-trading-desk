# VTR Trading Desk — Project Status

**Last updated:** 2026-12-24  
**Project baseline:** `0.1.0`  
**Production feature release:** Investment Desk 1.0 (`REL-1.0`)  
**Production branch:** `main`  
**Development branch:** `preview`  
**Release PR:** #89, merged; follow-up safety/CI PRs #90–#93 merged.

## Executive summary

The Investment Desk 1.0 foundation is deployed to Cloudflare Pages Production. It adds the authenticated, read-only portfolio view and the supporting HDFC statement and AI cost-basis reconciliation code. Production statement imports remain disabled; no personal portfolio data was copied as part of this code release.

Production D1 is `vtr-trading-prod`; Preview D1 is `vtr-trading-preview`. The latest verified Preview deployment uses the Preview database and `APP_ENV=preview`. The latest Production deployment uses the Production database and `APP_ENV=production`.

## Deployed in Investment Desk 1.0

- Authenticated, read-only portfolio summary API and Investment Desk dashboard.
- Portfolio valuation, P&L, allocation, concentration and cost-basis provenance views.
- HDFC Sky PDF parsing and statement preview/import endpoints. Import is allowed only in explicit Preview environment.
- AI-generated HDFC cost-basis CSV parsing and preview/import endpoints. Import is allowed only in explicit Preview environment; cost basis remains `unverified`.
- Read-only EOD marquee endpoint; no automatic market-data provider or ingestion is active.
- Explicit `APP_ENV` fail-closed guards for PDF and CSV imports. Unknown or missing environment values are denied.
- Separate Wrangler and Cloudflare Pages D1 bindings for Preview and Production.

## Validation evidence

- GitHub Actions Contract Tests: **57 Python tests passed**.
- Pages Function tests: **8 tests passed**, including regression tests that verify PDF and CSV imports reject `production` and missing `APP_ENV`.
- Preview Pages deployment succeeded with `APP_ENV=preview` and D1 binding `vtr-trading-preview`.
- Production Pages deployment succeeded with `APP_ENV=production` and D1 binding `vtr-trading-prod`.
- Production D1 read-only verification: 0 portfolio snapshots, 0 portfolio positions, 0 statement imports and 0 paper accounts. Five migration records (0001–0005) are present.

## Explicitly not included

- Production statement import or portfolio-data transfer.
- Automatic NSE website collection or automated Bhavcopy ingestion.
- Upstox integration or any live market-data provider.
- Paper trading runtime or activation of paper accounts.
- Backtesting and RiskWall runtime promotion.
- AI Copilot, broker integration and live trading.

## Remaining work / gates

1. Owner smoke-test the authenticated Production UI/API in a browser session.
2. If the Production portfolio is to be populated, perform a separately reviewed one-time opening-balance import. Do not replay the Preview opening import automatically.
3. Keep statement and AI CSV import paths Preview-only until a deliberate Production data-import workflow is designed and approved.
4. Continue the separate audit and readiness work for market data, backtesting, RiskWall and paper runtime.

## Data and security boundaries

- Production and Preview use distinct D1 databases.
- Portfolio APIs require a cryptographically validated Cloudflare Access JWT and owner identity.
- Origin headers are not authentication.
- PDF and CSV imports are allowed only when server-side `APP_ENV` is exactly `preview`; missing/unknown values fail closed.
- AI-derived cost basis remains `unverified` and is not represented as broker-confirmed cost basis.
- EOD observations and statement values remain distinct. No market-data refresh is active.
- No live order capability is included.

## Release status

Investment Desk 1.0 is deployed. This does not mean the entire Trading Desk platform is production-complete; paper trading, RiskWall runtime, automated market data and live broker connectivity remain outside this release.
