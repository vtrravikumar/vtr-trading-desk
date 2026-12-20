# Deterministic backtesting foundation

## Execution contract

- Long-only cash equity; no leverage, shorting, derivatives, partial fills or broker integration.
- Signals are interpreted as generated after the close of their keyed session and are eligible at the next available daily bar's open. They never fill at the signal close.
- Entry quantity and protective stop are explicit signal inputs; this foundation does not invent a strategy or sizing model.
- Market fills apply configurable adverse slippage and half-spread. Brokerage/statutory cost rates are configurable basis points. Defaults are zero for transparent synthetic tests, not claims about actual Indian transaction charges.
- Entries are rejected, never partially filled, if the actual slipped fill notional exceeds the configured position cap, available cash is insufficient, or stop/target levels are on the wrong side of the actual entry fill.
- Duplicate same-instrument signals on one session are rejected rather than silently overwriting one another.
- Protective stops/targets are evaluated against daily OHLC. If both levels are touched in one bar, stop wins conservatively. If the open gaps through a stop/target, the open is the reference fill, then adverse execution costs apply.
- A missing instrument bar does not fabricate a price. Mark-to-market uses the last observed close; stale-mark age is not yet measured and must be addressed in data-quality integration.
- Signals left at the end of the available test window and positions still open at the end are explicitly counted in the result. Open positions remain marked to the last available close and are not force-liquidated.

## Reported outputs

The deterministic result includes the equity curve and closed-trade ledger, gross/net realised P&L, total costs, net return, peak-to-trough drawdown, win rate, profit factor, average win/loss, average holding sessions, turnover ratio, annualised daily-return volatility, Sharpe and Sortino ratios, open-position count, unfilled end-of-window signal count and rejected-entry count.

Sharpe and Sortino use a zero risk-free rate and daily observations annualised with 252 sessions. Profit factor is null when there are no losing closed trades; risk ratios are null when their denominator is zero. These are descriptive sample metrics, not promotion evidence by themselves.

## Scope and limitations

The engine accepts explicit dated signals and validated normalized bars. It does not create signals, calculate risk-based position size, enforce the full family Risk Wall, compare a benchmark TRI, model corporate actions, or claim realistic liquidity/market impact. It does not yet compute annualised return or regime-specific metrics. Missing-bar stale valuation is not yet age-bounded. It is a deterministic event simulator foundation, not a strategy evaluation or promotion gate. Synthetic data only until source permissions and account terms are verified.
