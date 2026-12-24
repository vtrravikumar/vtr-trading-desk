# REL-044 — Automated NSE EOD ingestion

**Status:** Architecture and source-permission gate in progress  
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

## REL-044A source-permission findings (2026-12-24)

Official NSE documentation was reviewed before implementing automated retrieval:

- NSE's current Terms of Use (https://www.nseindia.in/static/nse-terms-of-use) prohibit systematic or automated data collection activities on or in relation to the NSE website. They also restrict copying, storing in an electronic retrieval system, and other uses of website content without prior written permission, except where content is expressly available for download and subject to the stated restrictions.
- The same Terms of Use expressly state that website data/content must not be used for gaming, virtual trading or simulation activities.
- NSE's Data Sharing & Usage Policy (https://www.nseindia.in/static/market-data/nse-data-policy) describes market-data access through subscriber agreements and imposes use, handling and redistribution restrictions.
- The All Reports page makes the CM-UDiFF Common Bhavcopy Final ZIP available for manual download. Availability for manual download is not, by itself, evidence that unattended automated retrieval, persistent electronic storage, or use in a paper/simulation product is authorised.

**Gate decision:** Direct automated retrieval from NSE website endpoints is blocked unless VTR obtains written permission that expressly covers the intended automated retrieval, private electronic storage, portfolio valuation, and paper-trading/simulation use. Do not infer permission from public file availability.

**Required owner action:** Obtain written confirmation from NSE/NSE Data & Analytics for the exact intended use, or select a licensed market-data provider whose contract expressly permits the required EOD data use. Retain the response/agreement reference and scope in the project records. No external request has been sent on the owner's behalf.

**Safe interim operation:** Continue owner-initiated manual download and upload only to the extent permitted by the applicable terms; do not automate the browser, scrape report endpoints, or schedule unattended requests. If the terms' simulation restriction applies to the intended use, obtain clarification/permission before using those data in the paper-trading feature as well.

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
