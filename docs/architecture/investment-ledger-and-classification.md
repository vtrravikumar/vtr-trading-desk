# Investment instrument, transaction and classification model

**Status:** Partially implemented in Preview; opening-balance integration PR in progress  
**Environment:** Preview-first  
**Decision date:** 2026-12-25

## Context

The current portfolio import model stores statement snapshots and positions. It is suitable for opening-balance reconciliation, but it should not become the ongoing source of truth for future buys and sells. The owner will record each subsequent transaction in VTR Trading Desk.

## Decision

Introduce a broker-neutral investment ledger with an instrument master and an append-only transaction journal. Current holdings, average cost, realised P&L and remaining quantity are derived projections. Do not directly edit a holding to represent a trade.

### Instrument master

One canonical instrument record per security, keyed primarily by ISIN and retaining exchange/symbol identity. Store asset class and instrument status. Symbol changes must not create a new security when the ISIN is unchanged. Instruments without a reliable ISIN require an explicit alternate identity and must not be silently merged.

### Classification lifecycle

- On first instrument creation, attempt an Upstox Company Fundamentals profile lookup using the canonical ISIN.
- The Preview Worker reads the existing `UPSTOX_ANALYTICS_TOKEN` secret; tokens are never sent to the browser or stored in D1.
- Store the provider's raw classification observation, provider, retrieval timestamp, response hash, and provider schema/version metadata as append-only evidence.
- Keep provider-returned sector distinct from NSE taxonomy levels. Do not claim NSE four-level classification unless a verified mapping is available.
- Lookup failure does not block instrument creation or transaction recording. Classification remains pending/unavailable/unknown.
- Reuse existing classification on subsequent buys/sells. Refresh is an explicit operation or a future scheduled maintenance workflow, not a per-transaction API call.
- Never infer classification from ticker text or company name.

### Transaction journal

Record each buy/sell as an immutable transaction with:
- transaction ID and canonical instrument ID;
- trade date/time and timezone;
- side (buy/sell), quantity and unit price;
- fees/charges and currency;
- optional broker, order/trade reference and owner note;
- source/provenance and creation timestamp.

Corrections use a compensating/reversal transaction with an audit reference; existing transactions are not edited or deleted. Reject a sell that exceeds available quantity unless a future explicitly modelled short position is approved.

### Derived holdings and accounting

- Net quantity is derived from buys minus sells.
- Average cost and realised P&L use an explicitly documented cost method; the initial implementation must select and test one method before reporting values as authoritative.
- Unmatched opening balances remain clearly labelled as opening-balance imports until reconciled to transactions.
- Existing HDFC statement/AI imports remain opening-balance evidence and are not retroactively fabricated into individual trades.
- Official NSE EOD prices remain separate from Upstox intraday/provider values.

## Security and environment boundaries

- Preview only for initial implementation and API validation.
- Read the existing Preview secret `UPSTOX_ANALYTICS_TOKEN`; never expose it in responses, logs, client payloads, or repository files.
- Do not add the token to Production or change Production configuration.
- Do not apply D1 migrations until the migration PR is reviewed and explicitly approved.
- Provider errors, missing entitlements, unsupported asset classes and rate limits must fail soft: transaction entry remains possible and classification stays unknown.

## Delivery sequence

1. Instrument master and append-only classification observations, including a Preview-only Upstox profile adapter and deterministic mocked tests.
2. Append-only transaction schema and transaction APIs with validation/idempotency.
3. Import the opening snapshot once into an append-only opening-balance table; seed weighted-average ledger replay from those balances while preserving original cost-basis provenance and confidence.
4. Integrate ledger-derived quantity/cost/P&L with the main Investment Desk summary and valuation pipeline; classification is fetched once at instrument creation and displayed with provenance.
5. Backfill existing 19 instruments through an explicit Preview-only owner-triggered job after endpoint response and entitlement are validated. No synthetic classification values.
6. Reconcile classification coverage and sector concentration calculations. Unknown exposure remains visible.

## Acceptance gates

- Exact ISIN lookup and response validation tests.
- Secret never appears in client responses or logs.
- Upstox timeout/401/403/429/5xx handling leaves transaction creation available.
- Duplicate instrument creation and duplicate transaction submission are idempotent.
- Append-only transaction and classification evidence constraints.
- Quantity and cost-basis arithmetic tests, including partial sells and reversals.
- Opening-balance reconciliation without invented transaction history.
- Provider classification is not labelled as NSE taxonomy without an explicit verified mapping.
- Preview CI, deployment and D1 verification before any Production proposal.
