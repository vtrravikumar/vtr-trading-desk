# REL-025 — Market-data source and refresh decision

**Decision date:** 2026-12-23  
**Decision:** Use Upstox market-data APIs for the owner's private VTR Trading Desk, subject to account authorisation and credentials. Do not scrape NSE website pages or reuse unofficial NSE endpoints.

## Why this source

Upstox's published API Usage Policy currently permits an individual account holder to fetch historical, intraday and live data for their own analysis, store raw/normalised data long-term for private use, and use it for backtesting, ML research and paper trading within API limits. It explicitly prohibits showing or redistributing that Upstox market data to other users, including via free or paid platforms. This is therefore suitable only while VTR remains an owner-only private workspace. If access is ever shared with another person, market-data display must be disabled or a separately authorised vendor arrangement obtained.

Official policy: https://upstox.com/developer/api-documentation/api-usage-policy/

Upstox Historical Candle Data V3 supports daily candles, with daily/weekly/monthly history available from January 2000. A daily interval request is `unit=days, interval=1`. Published historical candle limits are 50 requests/second, 500/minute and 2,000 per 30 minutes; the implementation should remain far below those limits and throttle/retry safely.

Official API: https://upstox.com/developer/api-documentation/v3/get-historical-candle-data/  
Official rate limits: https://upstox.com/developer/api-documentation/rate-limiting/

NSE's website terms prohibit systematic/automated collection and scraping, and prohibit using website content for virtual trading or simulation. The NSE Data Sharing & Usage Policy separately governs licensed data access and redistribution. We will not scrape NSE website content or treat public website visibility as a data licence.

NSE website terms: https://www.nseindia.in/static/nse-terms-of-use  
NSE Data Sharing & Usage Policy: https://www.nseindia.in/static/market-data/nse-data-policy

## V1.0 operating mode

- The data account is the owner's Upstox account; credentials remain in Cloudflare secrets, never in Git or browser code.
- Access token handling must account for Upstox's OAuth/token expiry model. No assumption of a permanent token. A refresh/reauthorisation procedure is required before unattended daily refresh can be called operational.
- Use Upstox's official instrument master and instrument keys; resolve instruments by exact ISIN first, validate exchange/segment, and reject ambiguous or missing mappings.
- Use V3 historical daily candles as the authoritative EOD source for the initial release. Do not use LTP as a substitute for a completed daily close.
- Store source name, instrument key, ISIN, candle timestamp/session date, OHLCV, retrieval timestamp, response/request metadata and validation status.
- Run after the NSE session is complete, with an exchange calendar and a conservative delay. Do not label the current session's candle final until confirmed by the source.
- Idempotently upsert by instrument identity + session date; preserve ingestion provenance and corrections. Do not silently overwrite a previously accepted value without recording the correction.
- Mark data stale when expected sessions are missing. Provider errors, expired credentials, missing candles, corporate-action discontinuities or instrument ambiguity must fail closed and surface exceptions.
- Daily data ingestion is for the user's own private Investment Desk, research, backtests and private paper trading only. No public API, user-facing market-data sharing, redistribution, SaaS or third-party access.

## Required implementation gates

1. Owner creates/configures an Upstox API application and completes OAuth consent; client ID/secret and authorised access-token workflow are stored securely.
2. Verify the account's current API entitlement and that the account can retrieve required NSE_EQ daily candles for the owner's ISIN universe.
3. Verify instrument-master download format, update frequency and exact ISIN mapping.
4. Implement provider adapter, scheduler, rate limiting, retry/backoff, freshness monitor, D1 persistence and data-quality checks.
5. Test missing/duplicate candles, non-trading days, suspended/delisted instruments, expired token, provider outage, partial batch and corrected candles.
6. Keep data access restricted to the owner. Reassess licensing before any additional user or public deployment.

## Consequence

Upstox is the selected provider for private-use implementation; daily automated ingestion is **not yet operational**. It remains gated on the owner's OAuth setup and an end-to-end Preview validation. If those prerequisites are not completed for v1.0, the product must show manual/imported data mode and must not claim automatic daily refresh.
