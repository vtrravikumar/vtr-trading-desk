# REL-044 — Automated NSE EOD ingestion

**Status:** NSE automation permission gate in progress; Upstox read-only Preview adapter implemented and live LTP path verified  
**Target environment:** Cloudflare Preview only  
**Date opened:** 2026-12-24  
**Owner:** VTRRK

## Objective

Remove the daily manual Bhavcopy download/upload step while preserving NSE final Bhavcopy as the authoritative daily close source. Upstox may later provide intraday live/near-live prices as a separate, optional layer. The two sources coexist: EOD close remains the canonical official daily reference; intraday quotes are time-stamped current-market observations and never overwrite EOD history.

## Current verified baseline

- The owner-confirmed 23-Dec-2026 import is already present in Preview D1; do not re-import it.
- The market-wide NSE CM EQ dataset and marquee are implemented.
- The owner-confirmed 19-position portfolio valuation is available in Preview.
- The manual upload/preview/confirm path is working and remains the fallback until automation is proven.
- The existing `GET /api/market-data/status` reports Upstox credential configuration only; it deliberately does not claim provider connectivity.
- No approved automated source is currently connected.

## Agreed dual-source market-data model

### 1. NSE final Bhavcopy — canonical daily EOD source

- Retrieve the official NSE CM UDiFF final Bhavcopy ZIP after NSE publishes it for the completed trading session, using an approved/authorised retrieval mechanism.
- Extract and validate the CSV, then ingest the complete CM EQ universe.
- The EOD close for each session is the canonical daily closing price and is stored as an immutable, source-attributed observation.
- Until a newer session's final Bhavcopy is successfully ingested, the latest successful EOD close remains the trusted reference price. For example, on the morning of 24-Dec before 24-Dec final Bhavcopy is published, the latest canonical EOD reference is the 23-Dec close.
- When the 24-Dec final file becomes available and passes validation, its close becomes the latest canonical EOD reference and remains so until the next session's final file is successfully ingested.

### 2. Upstox — optional intraday live-price layer

- Upstox may be integrated later for read-only intraday quotes/market prices during the trading session, subject to account activation, entitlements and permitted private use.
- Intraday observations are timestamped and stored separately from official EOD observations. They can drive a clearly labelled live/last-quote display and optional intraday mark-to-market.
- Upstox intraday values must never overwrite, replace or masquerade as the official NSE EOD close.
- At the start of a session, the dashboard can show the latest successful NSE EOD close until a valid Upstox quote arrives. During the session, show the latest valid Upstox quote with its observation time and an explicit **LIVE / INTRADAY** label. After market close, keep the last intraday quote labelled as such until the new NSE final Bhavcopy arrives; once ingested, promote the new official EOD close as the canonical daily reference.
- If Upstox is unavailable or not configured, the product remains useful with the latest NSE EOD close and a visible as-of date. It must not invent a live price or imply intraday freshness.

### 3. Retrieval permission and reliability gate

Automated NSE Bhavcopy retrieval must use a documented, approved route. Do not build an unauthorised website scraper or bypass source restrictions. Confirm that the selected retrieval method and intended private retrieval/storage/valuation use are permitted. If direct automated retrieval is not approved, retain the owner-supplied official Bhavcopy upload as the fallback and report that automated retrieval is not enabled.

Upstox permission and credentials are a separate future gate for the optional intraday layer; they are not a prerequisite for REL-044's NSE EOD automation.

## Zero-cost provider decision update (2026-12-24)

The owner has set a firm constraint: no additional paid market-data subscriptions or recurring provider costs.

Upstox's published API Usage Policy currently states that individual account holders may fetch historical, intraday and live data for their own analysis, store raw/normalised data long term, use it for backtesting/research, and paper trade with virtual capital for their own private use. It prohibits showing Upstox market data to other users or redistributing it. The Upstox Analytics Token is documented as free, read-only and valid for one year.

References:
- https://upstox.com/developer/api-documentation/api-usage-policy/
- https://upstox.com/developer/api-documentation/analytics-token/
- https://upstox.com/developer/api-documentation/rate-limiting/

**Decision:** Prefer the free Upstox Analytics Token for this owner's private market-data and paper-trading workflow, subject to confirming account eligibility, API endpoint coverage, rate limits and that the Trading Desk remains private to the owner. Do not buy Upstox Plus or any other subscription. Do not expose Upstox-derived prices/data to other users.

**Important source distinction:** Upstox historical daily candles are Upstox-provided observations, not the NSE-published final Bhavcopy file. Store and label them as Upstox-sourced EOD data, with provider timestamp and retrieval metadata. Do not describe them as official NSE Bhavcopy closes. Retain the existing NSE final Bhavcopy as the desired authoritative reference only if a compliant, no-cost route and the intended use are explicitly confirmed. NSE website data must not be automated or used for virtual trading/simulation absent explicit written permission covering that use.

**Interim plan:** Keep existing imported records unchanged. First validate Upstox Analytics Token access against a small set of known instruments and dates in Preview. Compare returned daily candles with existing imported closes, record discrepancies and source provenance, then decide whether Upstox daily candles can safely power private portfolio valuation. Do not backfill/overwrite existing history or enable scheduled ingestion until the proof and reconciliation tests pass.

## Proposed architecture

1. **NSE EOD scheduler:** a dedicated Cloudflare Worker with a Cron Trigger, separate from the Pages dashboard. Run after the expected final Bhavcopy publication window and retry safely until the session's final file is available. Resolve actual Asia/Kolkata NSE trading-session dates; skip holidays/weekends.
2. **NSE file retriever:** use the approved retrieval route, retain original filename, download timestamp and file fingerprint; enforce response size and timeout limits.
3. **Parser and validator:** extract the CSV and validate filename/date, required UDiFF columns, CM segment, NSE source, ISIN format, series, positive prices, volumes, duplicate keys and expected dataset completeness. Reject partial, stale or malformed files.
4. **Canonical EOD normalisation:** map by ISIN and retain symbol, series, close, previous close, volume, source, trading date, retrieval timestamp and source fingerprint.
5. **Idempotent EOD persistence:** append immutable observations. Reprocessing the same source/date/fingerprint is a no-op. A corrected official file is recorded as a new revision with explicit correction provenance; never silently overwrite history.
6. **Portfolio valuation:** independently reconcile current holdings by exact ISIN against the new EOD file. Create a complete valuation only when every required holding has one unambiguous valid price; otherwise show an incomplete/error state and retain the last known good valuation.
7. **Optional Upstox intraday adapter (future sub-milestone):** fetch permitted read-only quotes, timestamp them, apply freshness limits and persist separately. Do not couple this to EOD file ingestion.
8. **Price selection policy:** expose distinct fields/states for `official_eod_close` and `latest_intraday_quote`. The UI must display source, price date/time and label. EOD is the canonical daily reference; a fresh intraday quote may be used only in a separately labelled live display/mark.
9. **Health and alerting:** expose last EOD attempt, last successful EOD session, file source/fingerprint, retrieval time, row count, validation status, retry/failure reason and stale status. Show Upstox connection/quote freshness independently.
10. **Manual recovery:** retain the existing owner-confirmed upload path as a controlled fallback using the same validation, provenance and idempotency rules.

## Security and operational controls

- Worker secret is stored only as a Cloudflare Preview secret; never in GitHub, D1, logs or chat.
- Scheduled job is not publicly callable. Any manual re-run endpoint must be authenticated, owner-only, same-origin where browser initiated, rate-limited and protected against concurrent runs.
- Add a D1 lease/lock or equivalent single-flight mechanism to prevent overlapping runs.
- Use bounded fetch timeouts, retry with backoff, maximum response sizes and explicit provider rate limits.
- Fail closed on provider errors, invalid dates, unexpected series, missing ISINs, duplicates, partial files or stale data.
- Keep market-wide EQ storage separate from portfolio valuation tables.
- Preview credentials, scheduler and D1 only. Production remains untouched until separately approved.

## Acceptance criteria

- [ ] Written/clear permission and current entitlement confirmed for the exact source, storage and private-use scope.
- [ ] Provider endpoint and authentication validated with a read-only credential in Preview.
- [ ] Scheduler fires only after the expected final-data publication window and resolves actual NSE session dates.
- [ ] A successful run ingests the full expected EQ universe and records source, session date, retrieval timestamp and fingerprint.
- [ ] All 19 current holdings reconcile by exact ISIN and produce a complete valuation, or a clear fail-closed exception.
- [ ] Re-running the same dataset is idempotent and creates no duplicate market rows or valuation.
- [ ] Corrected/revised data is versioned and traceable.
- [ ] Provider outage, delayed data, malformed response, missing instruments, duplicate ISIN/series, rate limit and partial response tests pass.
- [ ] Dashboard/System Health shows last successful EOD session, file provenance, freshness and failure state.\n- [ ] If Upstox is later enabled, intraday quotes are separately timestamped/labelled and cannot overwrite EOD observations.\n- [ ] With Upstox absent or unavailable, latest successful EOD close remains the trusted displayed reference.
- [ ] Manual upload fallback remains operational.
- [ ] Preview deployment and D1 validation completed; Production remains unchanged.

## Implementation sequence

- **REL-044A — Source approval and provider proof:** confirm the approved source, permitted use, account activation, endpoint entitlements and safe credential setup.
- **REL-044B — Scheduled ingestion worker:** build the isolated Cron Worker, session resolver, provider adapter and single-flight execution.
- **REL-044C — Idempotent persistence and valuation:** connect validated data to existing append-only D1 tables, preserving history and portfolio reconciliation.
- **REL-044D — Freshness, alerts and recovery:** add observable run status, failure handling, retries and manual fallback verification.

## Current decision

NSE final Bhavcopy is the primary and authoritative daily EOD source. Upstox is optional and complementary for intraday prices. Do not build an unauthorised NSE website scraper or enable a guessed endpoint. Begin with REL-044A to establish an approved automated file-retrieval route. The manual upload remains available until scheduled retrieval passes the full acceptance suite.


## Preview implementation and policy verification — 2026-12-26

The Upstox portion is no longer only a future design. Preview now contains:
- An authenticated `GET /api/market-data/quotes` adapter using the documented LTP V3 endpoint.
- An authenticated, bounded `GET /api/market-data/candles` adapter using historical daily candles.
- A shared `ENABLE_UPSTOX_LIVE_QUOTES` feature flag, with per-environment configuration and secret isolation.
- Synthetic provider-response tests for authentication, same-origin enforcement, malformed/incomplete responses, rate limits, provider errors and secret non-disclosure.
- Dashboard-on-load and explicit manual quote refresh; no recurring browser polling or persisted intraday quote history.

The authenticated Preview dashboard has returned 18 live holding quotes. This is live LTP-path evidence for Preview, not evidence of scheduled ingestion, historical-candle live validation, or Production readiness.

### Current Upstox policy boundary

The current Upstox API Usage Policy permits an individual account holder's private analysis, storage, historical research/backtesting and virtual paper trading within API limits. It prohibits showing the data to other users or redistributing it. The Trading Desk must therefore remain owner-only behind Cloudflare Access while Upstox-derived data is in use. The Analytics Token is documented as read-only, long-lived and without static-IP requirement for market-data APIs. No order endpoints are included.

Official references:
- https://upstox.com/developer/api-documentation/api-usage-policy/
- https://upstox.com/developer/api-documentation/analytics-token/
- https://upstox.com/developer/api-documentation/rate-limiting/
- https://upstox.com/developer/api-documentation/ltp-v3/

### Remaining Upstox acceptance before Production code promotion

- [ ] Validate the historical daily-candle endpoint against a small set of live instruments/dates in Preview.
- [ ] Reconcile live quote coverage against all 19 portfolio holdings and document any instrument not supported by Upstox.
- [ ] Ensure UI distinguishes quote retrieval time from exchange last-traded time; LTP V3 response does not supply an exchange timestamp.
- [ ] Correct System Health wording so credential configuration, last successful live request and scheduled refresh are separate states.
- [ ] Confirm owner-only Access remains enforced on every route and no Upstox-derived data is exposed to other users.
- [ ] Run Preview CI, deployment and authenticated smoke tests; then prepare a focused Production PR. Keep Production quote flag/secret activation separately gated.
