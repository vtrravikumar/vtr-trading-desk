# Deterministic Market Data Core

**Status:** Normalized-data foundation; no provider adapter or licensed dataset is connected.

## Scope
Defines a strict daily OHLCV record, validation of normalized bars, and deterministic trailing SMA, Wilder RSI and Wilder ATR calculations. It does not fetch, scrape, redistribute or license market data.

## Integrity rules
- One instrument per validation call; duplicate sessions are rejected.
- OHLC values must be finite and positive; volume must be a non-negative integer.
- High/low consistency and timezone-aware observation timestamps are mandatory.
- Every record carries source provenance.
- Bars are sorted chronologically.
- Missing sessions are not fabricated. An authoritative exchange calendar is required to distinguish holidays, suspensions and missing records.
- Missing data is never interpreted as zero.

## Indicator semantics
- SMA is a trailing arithmetic mean.
- RSI uses Wilder smoothing and requires a full period of price changes before its first value.
- ATR uses true range including the previous close and Wilder smoothing.
- Warm-up values remain null; they are never backfilled.
- Each output at session t uses data available no later than t. Strategy execution timing must still define whether a close-based signal at t can first be acted on at t+1.

## Exclusions
No provider, benchmark TRI series, ETF constituent feed, strategy rule, position sizing, backtest engine or paper-order lifecycle is connected. Provider use remains gated by current account-level terms and permission confirmation. Tests use synthetic records only.
