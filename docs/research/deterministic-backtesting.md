# Deterministic backtesting foundation

## Execution contract

- Long-only cash equity; no leverage, shorting, derivatives, partial fills or broker integration.
- Signals are interpreted as generated after the close of their keyed session and are eligible at the next available daily bar's open. They never fill at the signal close.
- Entry quantity and protective stop are explicit signal inputs; this foundation does not invent a strategy or sizing model.
- Market fills apply configurable adverse slippage and half-spread. Brokerage/statutory cost rates are configurable basis points. Defaults are zero for transparent synthetic tests, not claims about actual Indian transaction charges.
- Entries that exceed configured per-position notional or available cash plus entry costs are rejected, never partially filled.
- Protective stops/targets are evaluated against daily OHLC. If both levels are touched in one bar, stop wins conservatively. If the open gaps through a stop/target, the open is the reference fill, then adverse execution costs apply.
- A missing instrument bar does not fabricate a price. Mark-to-market uses the last observed close and remains a limitation to surface in later data-quality integration.

## Scope and limitations

The engine accepts explicit dated signals and validated normalized bars. It does not create signals, calculate position size, enforce the full family Risk Wall, compare a benchmark TRI, model corporate actions, or claim realistic liquidity/market impact. It is a deterministic event simulator foundation, not a strategy evaluation or promotion gate. Synthetic data only until source permissions and account terms are verified.

## Outputs

Returns an equity curve, closed-trade ledger, gross/net P&L, cost totals, net return and peak-to-trough drawdown. Further validation metrics and portfolio-level risk controls will be layered on after execution semantics are reviewed through tests.
