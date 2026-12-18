# Market Data Quality Requirements

**Status:** Initial requirements; provider and market scope are undecided.

## Required metadata

Every market-data record should carry, where applicable:
- Instrument identifier and exchange.
- Currency and units.
- Event/market timestamp and timezone.
- Provider publication or update timestamp.
- Retrieval timestamp.
- Data interval/frequency.
- Source/provider and dataset version.
- Adjustment and corporate-action conventions.

## Validation

Before use, validate:
- Known instrument and exchange mapping.
- Expected schema, types, units and currency.
- Monotonic timestamps and duplicate records.
- Missing intervals and abnormal gaps.
- Plausible price/volume ranges.
- Market-session and holiday alignment.
- Corporate actions and adjusted/unadjusted series consistency.
- Staleness against a policy appropriate to the data frequency.

## Point-in-time integrity

Historical research must use only information that would have been available at the simulated decision time. This includes publication time for news and filings, not merely the date associated with the event.

Avoid:
- Look-ahead bias.
- Survivorship bias.
- Future corporate-action leakage.
- Revised data being silently substituted for originally available data.
- Training/test contamination.
- Treating missing observations as zero without an explicit policy.

## Failure policy

If a required input fails validation, mark the affected observation or run invalid. Do not silently fill or extrapolate critical values. Any permitted imputation must be documented, justified and tested.

## Provider and licensing review

Before choosing a data source, record coverage, latency, reliability, history depth, corporate-action support, terms of use, redistribution limits, cost and permitted automated use.
