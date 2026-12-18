# Investment Desk — Portfolio Analytics Foundation

**Status:** M1.1 first deterministic analytics slice. Not a live dashboard or connected data feed.

## Data flow

1. Owner imports an HDFC SKY Demat Holding Statement.
2. Parser extracts the source report date, ISIN and quantity buckets; the source statement total is checked.
3. Each ISIN is resolved against a dated, versioned instrument master. Unknown, inactive or duplicate/conflicting records remain unresolved.
4. Analytics uses reconciled quantities and approved official NSE end-of-day prices. Broker statement prices remain source evidence and do not become authoritative EOD prices.
5. The summary reports asset-class values, equity concentration denominator, single-name and sector exposure, coverage and exceptions.

## Classification boundaries

- Instrument asset class is distinct from the owner-controlled Core / Tactical-Satellite / Unclassified classification.
- The default owner classification is Unclassified. The analytics engine never changes it.
- Sector, industry, basic industry and macro-economic sector are separate taxonomy fields. Sector concentration uses the official NSE Indices second-level Sector.
- Commodity ETFs, InvITs/REITs, debt and other assets are shown separately and excluded from the approved equity concentration denominator pending a further owner decision.

## Concentration methodology

The denominator is current market value of direct equity plus equity ETFs. Cash and fixed deposits are excluded. Direct-equity single-name and sector exposure are calculated only when ISIN, quantity, price and classification are resolved.

Equity ETF market value is included in the denominator. Its sector attribution is included only when a complete, dated constituent list with non-negative weights summing to 100% is supplied. Missing/incomplete ETF look-through makes concentration coverage incomplete; it is never silently treated as zero. ETF market value is not added a second time on top of look-through attribution.

## Valuation and status

Only an input explicitly labelled `official_eod` is eligible for authoritative EOD valuation. Indicative or unverified prices are labelled accordingly. Missing price or quantity is an exception, not zero. A snapshot whose source holdings are unreconciled remains labelled unreconciled regardless of arithmetic checks.

## Snapshot comparisons

A change in market value between snapshots is not automatically labelled a trade or realised gain. Attribution requires transaction and corporate-action evidence. Without it, report only observed quantity/value changes and mark cause as undetermined.

## Privacy and activation gates

Only synthetic master fixtures are committed. Real statements, account identifiers and portfolio data must remain in a private, access-controlled store. Official NSE EOD and ETF constituent data sources require verified usage rights before automated ingestion or authoritative dashboards are activated.
