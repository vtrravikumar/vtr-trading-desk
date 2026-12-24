# VTR Trading Desk — Project Status

**Last updated:** 2026-12-24  
**Current baseline:** `0.1.0`  
**Release candidate:** Investment Desk 1.0 (not yet merged/deployed)  
**Production branch:** `main`  
**Release branch:** `release/1.0-investment-desk`  
**Development branch:** `preview`

## Executive summary

The Investment Desk release candidate brings the authenticated, read-only portfolio view and supporting statement/cost-basis reconciliation code from Preview onto a dedicated branch based on Production. It is intentionally separate from the broader Preview workstream.

Production D1 already has the required schema migrations 0002–0005 applied. This release does not import, delete or alter personal portfolio rows. HDFC statement and AI CSV write endpoints retain explicit Production-hostname guards, and the Production dashboard hides Preview-only import and market-data workflows.

## Included in this release candidate

- Cloudflare Access JWT validation middleware and authenticated portfolio summary API.
- Portfolio valuation, cost-basis provenance, P&L, allocation and concentration summary.
- HDFC Sky PDF parsing, statement preview and import endpoints; import remains disabled on Production.
- AI-generated HDFC cost-basis CSV parser, preview and import endpoints; import remains disabled on Production.
- Read-only EOD marquee API. No automated data provider or EOD import is enabled.
- Production dashboard updates with Preview-only workflows hidden.
- Migration files 0002–0005 retained in repository history. Production migration tracker already records these migrations as applied.

## Explicitly excluded

- Automatic NSE website collection or automated Bhavcopy ingestion.
- Upstox integration or any live market-data provider.
- Production statement import or portfolio data transfer.
- Paper trading runtime or activation of paper accounts.
- Backtesting and RiskWall runtime promotion.
- AI Copilot, broker integration and live trading.

## Release gates

1. GitHub Actions Python and Pages Function tests pass on the release PR.
2. Preview deployment succeeds with Preview D1 binding pointing to `vtr-trading-preview`.
3. Cloudflare Access audience configuration is verified in the deployed Pages Functions runtime.
4. Production dashboard/API smoke tests pass after merge and deployment.
5. Confirm no Production D1 portfolio rows were changed by deployment.
6. Rollback path and deployment identity are recorded.

## Data and security boundaries

- Production and Preview must use their respective D1 databases. Cloudflare Pages Preview binding has been corrected to `vtr-trading-preview`; verify the next deployment snapshot before using any Preview write workflow.
- Portfolio APIs require a cryptographically validated Cloudflare Access JWT and owner identity.
- No Origin header is treated as an authentication mechanism.
- Production import handlers reject writes by hostname; UI controls are hidden in Production.
- AI-derived cost basis remains `unverified`; it must not be represented as broker-confirmed cost basis.
- EOD observations and statement values remain distinct. No market-data refresh is active.
- No live order capability is included.

## Current status

This branch is a release candidate only. Do not call it Production-ready until all release gates above are evidenced by CI and deployment verification. The Production branch and deployment remain unchanged until the release PR is merged.
