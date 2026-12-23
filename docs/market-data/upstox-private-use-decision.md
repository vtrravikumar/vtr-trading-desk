# REL-025 — Market-data source and refresh decision

**Decision date:** 2026-12-23  
**Decision:** Use Upstox market-data APIs for the owner's private VTR Trading Desk. Prefer the Analytics Access Token for read-only market-data access; do not create an OAuth app unless a future capability specifically requires OAuth. Do not scrape NSE website pages or reuse unofficial NSE endpoints.

## Why this source

Upstox's published API Usage Policy currently permits an individual account holder to fetch historical, intraday and live data for their own analysis, store raw/normalised data long-term for private use, and use it for backtesting, ML research and paper trading within API limits. It prohibits showing or redistributing that market data to other users. This is suitable only while VTR remains an owner-only private workspace.

Official policy: https://upstox.com/developer/api-documentation/api-usage-policy/

## Authentication decision

Use the **Analytics Access Token** as the initial credential:

- It is generated directly from the Upstox Developer Apps page under the Analytics tab; no API app, API key/secret, redirect URI or OAuth callback is required.
- It is read-only and valid for one year.
- Market-data APIs, including Historical Candle Data V3, work without a registered static IP.
- Account-specific APIs (holdings, positions, funds and similar) require a registered static IP. We do not need these for the initial market-data integration.
- Only one Analytics Token may be active per Upstox account. Generating a replacement revokes the previous token.
- Treat the token as a password. Never paste it into ChatGPT, GitHub, source files, browser storage, screenshots or logs.

Official documentation:
- Analytics Token: https://upstox.com/developer/api-documentation/analytics-token/
- API Usage Policy: https://upstox.com/developer/api-documentation/api-usage-policy/
- Static-IP account API announcement: https://upstox.com/developer/api-documentation/announcements/analytics-token-static-ip/

The standard OAuth application flow remains a fallback only if a future feature requires a capability not supported by the Analytics Token. Do not create an Upstox API app or configure a redirect URL for the initial market-data scope.

## Market-data API

Use Upstox Historical Candle Data V3 for daily OHLCV. A daily interval request uses `unit=days, interval=1`; daily history is documented from January 2000. The published historical-candle rate limits are 50 requests/second, 500/minute and 2,000 per 30 minutes. The implementation must use conservative throttling and bounded retries.

Official API: https://upstox.com/developer/api-documentation/v3/get-historical-candle-data/  
Official rate limits: https://upstox.com/developer/api-documentation/rate-limiting/

Do not use LTP as a substitute for a completed daily close.

## V1.0 operating mode

- Use the owner's Upstox account and Analytics Token for private, read-only market data.
- Store the token only as a Cloudflare Pages secret/environment secret (for example, `UPSTOX_ANALYTICS_TOKEN`) scoped to Preview initially. Read it only in server-side Pages Functions. Never expose it to dashboard JavaScript or return it from an API.
- Do not add the token to Wrangler vars, D1, GitHub Actions logs, source code or any committed file. Do not log request Authorization headers or raw provider errors that may echo credentials.
- Use Upstox's official instrument master and instrument keys; resolve instruments by exact ISIN first, validate exchange/segment, and reject ambiguous or missing mappings.
- Store source name, instrument key, ISIN, candle timestamp/session date, OHLCV, retrieval timestamp, request metadata and validation status.
- Run after the NSE session is complete, with an approved exchange calendar and conservative delay. Do not label the current session's candle final until confirmed by the source.
- Idempotently upsert by instrument identity + session date; preserve ingestion provenance and corrections. Do not silently overwrite a previously accepted value without recording the correction.
- Mark data stale when expected sessions are missing. Provider errors, missing candles, corporate-action discontinuities or instrument ambiguity must fail closed and surface exceptions.
- Data is for the user's own private Investment Desk, research, backtests and private paper trading only. No public API, user-facing market-data sharing, redistribution, SaaS or third-party access.

## Required implementation gates

1. Owner generates the Analytics Token in Upstox Developer Apps after confirming the Analytics tab is available.
2. Owner stores it directly in the Preview Cloudflare Pages secret named `UPSTOX_ANALYTICS_TOKEN`; the value must never be sent in chat or committed.
3. Implement a server-side credential-presence/health check that reports only configured/not-configured and never returns token material.
4. Verify the token can retrieve daily candles for selected NSE_EQ instruments and the owner's ISIN universe.
5. Verify instrument-master format, update frequency and exact ISIN mapping.
6. Implement provider adapter, scheduled ingestion, rate limiting, retry/backoff, freshness monitor, Preview D1 persistence and data-quality checks.
7. Test missing/duplicate candles, non-trading days, suspended/delisted instruments, expired/revoked token, provider outage, partial batch and corrected candles.
8. Keep data access restricted to the owner. Reassess licensing before any additional user or public deployment.

## Consequence

Upstox is selected for private-use market-data integration. The Analytics Token is the preferred initial credential; no OAuth app is needed for this scope. Automated daily ingestion is **not yet operational** and must not be represented as connected until end-to-end Preview retrieval, persistence, freshness and failure tests pass.
