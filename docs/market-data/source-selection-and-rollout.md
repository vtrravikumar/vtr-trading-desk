# Market Data Source Selection and Rollout

**Decision status:** Owner-approved architecture decision  
**Decision date:** 2026-12-19  
**Scope:** VTR Trading Desk market-data sourcing  
**Budget target:** Under INR 3,000/month  
**Initial frequency:** End-of-day (EOD); delayed intraday is a later capability  
**Use:** Private personal use

## 1. Decision

Adopt a staged, provider-neutral market-data architecture:

- **Initial foundation:** Use publicly downloadable NSE EOD reports only for permitted Investment Desk valuation, source familiarisation, and independent data-quality reference work. Do not use NSE website data as a Trading Desk backtesting or paper-trading input unless NSE grants the necessary written permission/licence.
- **Phase 1A:** Integrate Upstox as the candidate primary data provider for Trading Desk historical candles and internal paper-trading/research, using read-only access. Activate this only after confirming the current account/API terms and written scope cover the intended private automated research, historical storage, backtesting and paper trading.
- Keep all provider integrations behind a provider-neutral adapter. No broker order placement, live execution, or order-management permissions are part of this decision.

This decision does not imply that public availability equals permission for automated collection, storage, simulation, redistribution, or commercial use.

## 2. Source roles

| Source | Permitted/intended role | Restrictions / gates |
|---|---|---|
| NSE public EOD reports | Investment Desk EOD valuation where permitted; independent reference and reconciliation checks | Do not use website data for virtual trading, simulation or backtesting where NSE terms prohibit it. Verify current terms and download conditions before automation or bulk storage. |
| Upstox API | Phase 1A candidate for Trading Desk historical candles and private paper-trading feed | Verify account eligibility, current API terms, private-use scope, automated retrieval, retention/storage, historical backtesting and paper-trading permissions before activation. Read-only credentials only. |
| NSE Indices / official index sources | TRI benchmark data | Separate access and usage-rights check; do not assume stock-market API access includes TRI. |
| Official AMC ETF disclosures | ETF constituents, weights, AUM and disclosure dates | Preserve source document, as-of date and completeness; no assumption that disclosures are point-in-time historical data. |

## 3. Initial NSE foundation

Use the official NSE reports portal as the discovery/download location for current EOD report formats, including the current UDiFF Common Bhavcopy Final format.

Implementation guardrails:

- Start with manual or otherwise expressly permitted downloads; do not build a scraper or bypass access controls.
- Store source filename, report date, retrieval timestamp (IST), source URL, checksum and parser version for each file.
- Preserve raw files unchanged; parse into canonical records in a separate step.
- Treat NSE data as an Investment Desk valuation/reference source only within the permitted scope.
- Do not feed NSE website data into Trading Desk backtests, simulated orders, paper positions or P&L unless the applicable licence/permission explicitly authorises that use.
- Missing, stale, malformed or ambiguous records remain unresolved; never substitute zero.

Official portal: https://www.nseindia.com/all-reports

## 4. Phase 1A: Upstox gate and integration

Before enabling Upstox ingestion, verify and record:

1. The API product and account are eligible for the intended private use.
2. Terms explicitly cover automated retrieval, personal research, historical backtesting and internal paper trading.
3. Local storage and retention of historical data are permitted, including any limits.
4. No redistribution, public display, multi-user access or commercial use is enabled.
5. Required instruments are covered: NSE cash equities and ETFs in our approved universe.
6. Historical depth, candle intervals, rate limits, adjustment conventions, corporate-action treatment and outage behaviour are documented.
7. The exact credential type is read-only and cannot place, modify or cancel orders.

If any permission is unclear, keep the provider disabled until written clarification is obtained. Do not infer rights from the existence of an API endpoint or a free API tier.

### Adapter contract

Implement a provider-neutral interface with operations conceptually equivalent to:

- list_instruments(as_of)
- get_daily_candles(instrument, start_date, end_date)
- get_intraday_candles(instrument, interval, start, end) — disabled initially
- get_quote(instrument) — disabled initially

Every returned record must retain provider, provider instrument key, exchange, instrument type, interval, exchange timestamp, retrieval timestamp, adjustment status, and source response/reference. Provider-specific identifiers must not become canonical instrument identifiers.

### Data quality controls

- Validate trading-session dates against the approved exchange calendar; do not infer holidays.
- Reject duplicate candles and invalid OHLC relationships.
- Validate non-negative volume/turnover and preserve missing values.
- Detect gaps, stale responses, out-of-order timestamps and provider revisions.
- Never silently forward-fill prices or replace missing records.
- Keep raw provider responses immutable and normalised records versioned.
- Record ingestion run ID, code version, provider/API version and validation outcome.
- Compare with NSE EOD reference data only where the reference-data use is permitted; mark comparison status and source rights.

## 5. Cost policy

Target total recurring market-data spend below INR 3,000/month.

- Initial NSE public EOD foundation: target zero subscription cost, subject to terms and permitted access.
- Upstox Phase 1A: prefer the lowest eligible read-only/API tier; verify current pricing, taxes, account requirements and terms before activation.
- Do not purchase real-time feeds in this phase.
- Any paid provider, exchange fee or budget increase requires owner approval.

## 6. Explicit exclusions

This decision does not authorise:

- Live order placement or broker trading APIs.
- Real-time feed subscriptions.
- Redistribution, public display, multi-user or commercial use.
- Using NSE website data for simulation/backtesting where prohibited.
- Assuming TRI benchmarks, ETF look-through history, corporate actions or delisted-security history are included in a stock-candle API.

## 7. Next implementation sequence

1. Add a source-rights/permission registry and record source roles.
2. Define the canonical daily market-data schema and provider-neutral adapter.
3. Implement an NSE report parser for permitted Investment Desk EOD use and reference validation only.
4. Obtain/record Upstox terms confirmation and account/API eligibility.
5. Implement Upstox daily-candle adapter behind a disabled-by-default feature flag.
6. Add ingestion tests using synthetic fixtures; do not commit licensed market data.
7. Enable Phase 1A only after the permission gate and data-quality tests pass.

## 8. Environment operating policy (owner-approved 2026-12-25)

- Preview and Production use the same Upstox live-quote implementation. Environment-specific behaviour is controlled only by configuration and separately scoped credentials, not divergent code paths.
- `ENABLE_UPSTOX_LIVE_QUOTES` is the shared switch: `true` enables live quote access in that environment; `false`, missing or invalid values keep it disabled. Preview is normally OFF and may be enabled temporarily for owner-led testing. Production is intended to remain ON after the separate owner go-live approval and credential setup.
- Preview may call Upstox historical daily-candle (EOD) endpoints for bounded, authenticated testing and research validation.
- The first dashboard integration fetches one holdings quote batch on load and supports explicit manual refresh; it does not run a periodic browser polling loop. Before enabling automatic refresh, add one environment-level polling/cache service so multiple tabs and browser refreshes do not create duplicate provider calls.
- NSE final Bhavcopy remains the authoritative Investment Desk EOD source. Upstox historical daily candles and intraday live quotes are separately attributed provider observations and must never overwrite NSE EOD records.
- Use synthetic fixtures for automated live-quote tests. Real Preview live testing requires its own Preview secret and explicit temporary flag enablement. Production credentials and activation remain separate and require owner approval.

## 9. Revisit triggers

Reassess this decision if Upstox terms change, permissions are unclear or withdrawn, required instruments/history are unavailable, the monthly cost exceeds the approved budget, or the system's use changes from private personal use.
