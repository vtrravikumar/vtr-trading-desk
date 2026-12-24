# REL-044 — Automated NSE EOD ingestion

**Status:** Architecture and source-permission gate in progress  
**Target environment:** Cloudflare Preview only  
**Date opened:** 2026-12-24  
**Owner:** VTRRK

## Objective

Remove the daily manual Bhavcopy download/upload step. After an approved source is available, Trading Desk should automatically ingest the latest completed NSE cash-equity EOD session, persist the complete EQ universe, refresh the owner's portfolio valuation, and expose freshness and failures clearly.

## Current verified baseline

- The owner-confirmed 23-Dec-2026 import is already present in Preview D1; do not re-import it.
- The market-wide NSE CM EQ dataset and marquee are implemented.
- The owner-confirmed 19-position portfolio valuation is available in Preview.
- The manual upload/preview/confirm path is working and remains the fallback until automation is proven.
- The existing `GET /api/market-data/status` reports Upstox credential configuration only; it deliberately does not claim provider connectivity.
- No approved automated source is currently connected.

## Source and permission gate — mandatory

Automated ingestion must not scrape the NSE website or bypass source restrictions. The system must only fetch data through a documented, approved source route with permission for private retrieval, storage, portfolio valuation and the intended research/paper use.

Candidate route:
- Upstox read-only Analytics Token and permitted historical candle/market-data endpoints, after account activation and verification of current account-level entitlements and terms.

Alternative:
- An NSE-provided/licensed machine-readable data feed or another provider with explicit permission for the intended use.

Until one route is approved and credentials/entitlements are validated, automated fetching remains disabled. The current manual owner-supplied official Bhavcopy workflow remains available. Do not label the system automated or connected prematurely.

## Proposed architecture

1. **Scheduler:** a dedicated Cloudflare Worker with a Cron Trigger, separate from the Pages dashboard. Schedule after the NSE cash-market close and expected final-data publication window, using Asia/Kolkata session dates.
2. **Provider adapter:** provider-neutral EOD interface. Provider-specific authentication and response parsing stay inside the adapter. Read-only credentials only; never request trading/order scopes.
3. **Session/date resolver:** use an approved NSE trading-session calendar. Skip weekends/holidays; do not assume the previous calendar day was a trading session.
4. **Fetch and validate:** retrieve the completed session's data; validate source identity, session date, schema, instrument identity, price fields, row counts, duplicates and completeness. Reject partial or stale datasets.
5. **Canonical normalisation:** map instruments by ISIN; retain symbol, series, close, previous close, volume, provider/source, as-of date, retrieval timestamp and source fingerprint.
6. **Idempotent persistence:** persist append-only market observations. A repeat of the same provider/source/date/fingerprint must be a no-op. A corrected dataset must be recorded as a new version with explicit correction provenance, never silently overwrite history.
7. **Portfolio valuation:** independently reconcile all current holdings by exact ISIN. Create a valuation only when every required holding has one unambiguous valid price; otherwise persist/display a failure or incomplete state without presenting a false complete total.
8. **Health and alerting:** expose last attempt, last successful session, source, retrieval time, row count, validation status, failure reason and stale status. A failed run must not advance the successful-data watermark.
9. **Manual recovery:** retain the existing owner-confirmed upload path as a controlled fallback, using the same canonical validation and idempotency rules.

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
- [ ] Dashboard/System Health shows last successful session, freshness, source and failure state.
- [ ] Manual upload fallback remains operational.
- [ ] Preview deployment and D1 validation completed; Production remains unchanged.

## Implementation sequence

- **REL-044A — Source approval and provider proof:** confirm the approved source, permitted use, account activation, endpoint entitlements and safe credential setup.
- **REL-044B — Scheduled ingestion worker:** build the isolated Cron Worker, session resolver, provider adapter and single-flight execution.
- **REL-044C — Idempotent persistence and valuation:** connect validated data to existing append-only D1 tables, preserving history and portfolio reconciliation.
- **REL-044D — Freshness, alerts and recovery:** add observable run status, failure handling, retries and manual fallback verification.

## Current decision

Do not build a live NSE scraper or enable a guessed provider endpoint. Begin with REL-044A. Once an approved provider route is available, continue the implementation without changing the user-facing manual workflow until automated runs pass the full acceptance suite.
