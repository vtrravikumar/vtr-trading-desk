# Deterministic backtesting foundation

## Execution contract

- Long-only cash equity; no leverage, shorting, derivatives, partial fills or broker integration.
- Signals are interpreted as generated after the close of their keyed session and are eligible at the next exchange session's open. Entries expire if their instrument has no bar then; exits persist until the next available instrument bar. They never fill at the signal close.
- Entry quantity and protective stop are explicit signal inputs; this foundation does not invent a strategy or sizing model.
- Market fills apply configurable adverse slippage and half-spread. Transaction fees support separate buy/sell basis-point rates and fixed per-side charges, with a caller-supplied schedule identifier. Legacy shared brokerage/statutory rates remain the fallback when side-specific rates are omitted. Defaults are zero for transparent synthetic tests, not claims about actual Indian transaction charges; production research must supply a dated, source-verified schedule.
- Entries are rejected, never partially filled, if the actual slipped fill notional exceeds the configured position cap, available cash is insufficient, or stop/target levels are on the wrong side of the actual entry fill.
- Due exits are processed before due entries at the same exchange-session open, with deterministic instrument ordering within each class. Exit proceeds may fund later entries in that session. Repeated exits use deterministic sequence/reason handling; cancellations and pending orders are reported.
- Entries on zero-volume bars are rejected. An optional `max_participation_rate` rejects (never partially fills) entries whose requested quantity exceeds the configured fraction of that session's reported volume. It is unset by default because a suitable participation policy must be selected per strategy/universe. Market impact, circuit-limit handling and conservative target-touch assumptions remain outstanding.
- Protective stops/targets are evaluated against daily OHLC. If both levels are touched in one bar, stop wins conservatively. If the open gaps through a stop/target, the open is the reference fill, then adverse execution costs apply.
- A missing instrument bar does not fabricate a price. Mark-to-market tracks age in supplied exchange sessions and fails before processing equity or orders if a mark exceeds the configured maximum (one session by default).
- Signals left at the end of the available test window and positions still open at the end are explicitly counted in the result. Open positions remain marked to the last available close and are not force-liquidated.

## Reported outputs

The deterministic result includes the equity curve and closed-trade ledger, gross/net realised P&L, total costs, net return, peak-to-trough drawdown, win rate, profit factor, average win/loss, average holding sessions, turnover ratio, annualised daily-return volatility, Sharpe and Sortino ratios, open-position count, filled/expired/rejected/cancelled order counts, pending exits, and per-position mark-age snapshots.

## Risk Wall contract

The shared `RiskWall` is called before every eligible simulated entry. Its immutable approved policy applies separately to Swing and Positional family ledgers, each starting at ₹1,25,000. Limits are ₹625 planned loss per trade, ₹2,500 aggregate open stop risk, ₹1,875 daily loss, ₹3,750 weekly loss, ₹10,000 peak drawdown, ₹25,000 position notional and five concurrent positions. Equality is allowed for trade risk, aggregate risk and notional; daily/weekly loss and drawdown halt at equality; the fifth concurrent position is allowed and the sixth is rejected.

Daily anchors are previous-close family equity for each NSE session date (exchange-local IST date). Weekly anchors reset at the first supplied trading session of a new Monday-based ISO week. Daily and weekly breaches latch through their respective periods; a drawdown breach latches for the lifetime of that Risk Wall state. Family equity includes realised and unrealised P&L, dividends, entry costs and estimated exit costs. Risk decisions use actual slipped entry fills; stop risk includes entry/exit fees, statutory charges, spread and slippage. Stable rejection codes and pre-decision snapshots are returned, together with a versioned final state snapshot that can be restored through the policy-version-checked API.

Sharpe and Sortino use a zero risk-free rate and daily observations annualised with 252 sessions. Profit factor is null when there are no losing closed trades; risk ratios are null when their denominator is zero. These are descriptive sample metrics, not promotion evidence by themselves.

## Scope and limitations

The engine accepts explicit dated signals, validated normalized bars, an explicit exchange-session calendar, and a per-instrument corporate-action declaration. Each series must declare raw or adjusted status and complete action history. Adjusted status applies consistently to all OHLC fields and identifies included action types. Raw split, bonus and reverse-split events transform quantities and price levels; fractional entitlements fail because cash-in-lieu is not modelled. Raw cash dividends credit entitled holdings on the effective session. Events already reflected in adjusted OHLC are recorded and not applied twice. Event-history completeness is an input attestation, not independently verified market data.

The backtest now enforces the family Risk Wall, but there is no paper runtime, durable state repository, authenticated snapshot storage or independent owner-controlled recovery workflow. The backtest's cash execution ledger is still shared across strategy families; separate family cash ledgers are required in the paper runtime. Same-open exit-before-entry ordering is now deterministic, with same-session exit proceeds available to later entries. The engine does not create signals, calculate risk-based position size, compare a benchmark TRI, model liquidity/market impact, corporate-action taxes or cash-in-lieu, or claim production readiness. It does not yet compute annualised return or regime-specific metrics. It is a deterministic research simulator, not a strategy evaluation or promotion gate. Synthetic data only until source permissions and account terms are verified.
