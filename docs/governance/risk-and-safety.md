# Risk and Safety Principles

**Status:** Design policy for all phases. Initial numerical paper-trading limits owner-approved 2026-12-18; live-trading limits are not authorised.

## 1. Non-negotiable rules

1. AI output is never an executable instruction.
2. No agent may access broker credentials or change risk limits.
3. No order bypasses the Risk Wall.
4. No live order is permitted in Phases 0–3.
5. Missing, stale, inconsistent or untrusted critical input means FAIL.
6. The Risk Wall may reduce or reject a proposal, never increase its risk.
7. Every state-changing action must be attributable and auditable.
8. Investment and Trading Desk capital, ledgers, positions, P&L and risk budgets remain separate.
9. Investment Desk portfolio changes require explicit human approval.
10. A kill switch must prevent new orders; cancellation and position handling follow a separately tested incident policy.

## 2. Desk-specific risk

### Investment Desk
- Initial portfolio monitoring includes single-name and sector concentration.
- Owner confirmed on 2026-12-18: retain 10% single-name and 30% sector levels as review/alert thresholds. They are not automatic sell rules.

**Approved concentration calculation:**
- Denominator is current market value of direct equity holdings plus ETF holdings.
- Exclude cash and fixed deposits from this denominator; report separately.
- For single-stock and sector exposure, add ETF underlying exposure where reliable look-through holdings/weights are available.
- Missing or incomplete ETF look-through is unknown/unresolved, never zero.
- Other asset classes remain outside this denominator and are reported separately until a rule is approved.
- Implementation must use consistent valuation timestamps and avoid double-counting ETF market value and underlying exposure.
- Crossing a threshold triggers explanation and review, never an automatic sale.
- Core/Tactical/Unclassified classification is manual by the owner. AI may recommend but cannot alter the classification without explicit owner approval.
- No portfolio order or rebalancing action occurs without explicit owner approval.


**Owner-approved sector taxonomy, valuation and freshness policy (2026-12-18):**
- Sector attribution uses the official NSE Indices four-level hierarchy (Macro-Economic Sector → Sector → Industry → Basic Industry); the second-level **Sector** is used for the 30% concentration review/alert. Retain all four levels and record the published source/version and effective/publication date. Official classifications are applied prospectively; preserve historical versions for backtests. Unknown classifications remain unknown; do not guess or manually split diversified businesses.
- Primary end-of-day valuation uses the official NSE closing price. Produce the authoritative snapshot after market close in IST, identified by trading date, exact timestamp and source. Use the latest successfully reconciled broker quantity; otherwise mark the portfolio unreconciled/incomplete. Record confirmed corporate-action quantity adjustments with audit history.
- Keep authoritative end-of-day snapshots separate from indicative intraday monitoring. During market hours, an intraday quote is current only if no more than 15 minutes old; stale quotes suppress actionable signals and new paper entries that depend on them.
- Require the current session's official close for EOD valuation. Do not silently carry forward an old close. Use the latest published NSE classification and latest available ETF constituent disclosure, recording version/as-of dates. Unverified classification is flagged outdated; stale/incomplete ETF look-through is unknown/partial, never zero.
- Missing data is never zero. Missing critical price or quantity makes valuation incomplete. Each snapshot records valuation date/time/timezone, market source, broker reconciliation timestamp, classification version/effective date, ETF constituent as-of date, freshness status and exceptions.
- Official taxonomy reference: [NSE Indices — Industry Classification](https://www.niftyindices.com/resources/industry-classification).

### Trading Desk
- Initial paper-trading virtual capital is ₹2,50,000 total (owner-approved 2026-12-18); this is simulation capital only, not live/funded capital.
- Owner approved an equal starting allocation: ₹1,25,000 to Swing and ₹1,25,000 to Positional.
- Every strategy has a separate virtual allocation and risk budget within its strategy-family allocation.
- Swing and positional strategies have separate limits and performance reporting.
- Initial numerical paper-trading limits are owner-approved as listed below; no implementation may exceed or silently alter them.
- Any later change to the 50:50 family allocation requires explicit owner approval and documented evidence.
- Aggregate exposure may be monitored across both desks, while accounting and risk budgets remain separate.

### Initial paper-trading numerical limits (owner-approved 2026-12-18)

Apply these limits independently to each strategy family, using its ₹1,25,000 virtual allocation as the percentage denominator. Swing and Positional start with identical limits.

| Control | Limit | Initial rupee value per family |
|---|---:|---:|
| Maximum planned risk per trade | 0.5% | ₹625 |
| Maximum aggregate open stop risk | 2.0% | ₹2,500 |
| Maximum daily loss | 1.5% | ₹1,875 |
| Maximum weekly loss | 3.0% | ₹3,750 |
| Maximum peak-to-trough drawdown | 8.0% | ₹10,000 |
| Maximum single-position notional | 20% | ₹25,000 |
| Maximum concurrent positions | 5 | 5 positions |

Definitions and enforcement:
- **Risk per trade:** planned loss from entry to the initial protective stop, multiplied by quantity, plus estimated transaction costs and slippage. Size positions so this does not exceed ₹625. A missing or invalid protective stop means reject the entry.
- **Aggregate open stop risk:** sum of remaining risk to valid protective stops across open positions, plus estimated costs/slippage; must not exceed ₹2,500. Do not assume stops guarantee fills at their trigger prices.
- **Daily and weekly loss:** include realised and unrealised P&L, fees, taxes and simulated slippage. Loss limits are based on the strategy-family starting allocation and do not reset on process restart. On reaching either limit, block new entries for the applicable period and require review before reactivation.
- **Drawdown:** measured from the highest recorded strategy-family equity to current equity, including realised and unrealised P&L and costs. At 8%, pause new entries and require explicit owner review before resuming.
- **Position notional:** market value at entry may not exceed ₹25,000 per position. This is a cap, not a target.
- **Concurrent positions:** no more than five open positions per family. Pending entries count toward exposure/position checks to prevent over-allocation.
- **Fail-closed behaviour:** missing, stale or inconsistent price, quantity, stop, equity, P&L, cost or instrument-status data rejects new entries. Risk checks are deterministic; AI cannot override or relax them.
- **Gap/slippage caveat:** actual losses may exceed planned stop risk in a gap, halt or illiquid market. The simulator must model conservative slippage and gap scenarios and report breaches rather than hiding them.
- These are initial paper-only limits. Any modification requires explicit owner approval, versioned policy change and audit record. They do not authorise live trading.

### Benchmarks and strategy-evidence gates (owner-approved 2026-12-18)

**Benchmark policy**
- **Primary benchmark for Swing and Positional:** Nifty 500 TRI.
- **Secondary market-context benchmark:** Nifty MidSmallcap 400 TRI.
- **Large-cap reference:** Nifty 50 TRI.
- For an ETF-focused strategy, additionally compare against the ETF's own underlying index total-return version where a reliable, comparable series is available.
- Use total-return series where available so dividends are treated consistently. Record the exact index variant, data vendor/source, currency, observation calendar and data timestamp. Do not silently substitute a price index for a TRI series; disclose any proxy and its limitations.
- Benchmark comparisons must use aligned dates and the same cash-flow, fee and tax assumptions. These are evaluation references, not investable portfolio allocations.

**Gate 1 — Historical backtest**
- Prefer at least five years of suitable historical data, where available, and include materially different market regimes (bull, bear and sideways).
- Require at least 100 completed trades for an initial statistical review. If the strategy naturally produces fewer trades, classify the evidence as insufficient rather than relaxing the threshold silently.
- Include realistic brokerage, statutory charges, taxes where applicable, bid/ask spread, slippage and market impact assumptions.
- Address survivorship bias, look-ahead bias, corporate actions, delisted securities, point-in-time universe membership and data gaps.
- Record all assumptions, code/version identifiers and data provenance.

**Gate 2 — Out-of-sample validation**
- Reserve at least 30% of the eligible historical period as untouched out-of-sample data.
- Do not tune parameters, select features or make discretionary rule changes using the reserved period.
- Use walk-forward validation and report each test window, not only a blended headline.
- Report in-sample, out-of-sample and walk-forward results separately. A failed out-of-sample result blocks promotion to paper trading until a new hypothesis/version is independently tested.

**Gate 3 — Paper trading**
- Minimum observation period: six calendar months.
- Minimum sample: 20 completed paper trades. If 20 trades are not completed, extend observation up to 12 months; if the sample is still insufficient, retain the strategy as inconclusive.
- Preserve the strategy version and rules throughout the evaluation. A material rule/parameter change creates a new version and restarts the relevant validation clock.
- Record signals, intended and simulated fills, rejected orders, costs, slippage, missed trades, data outages and Risk Wall decisions.

**Gate 4 — Promotion review**
- Positive net performance after all modelled costs over the paper evaluation period.
- Better risk-adjusted performance than the primary benchmark over comparable periods, with sample size and uncertainty disclosed.
- Drawdown and all risk controls remain within approved limits; no unresolved risk-limit breach.
- No unresolved data-quality, operational, reconciliation, security or audit failures.
- Review performance across market regimes and out-of-sample windows; report uncertainty and avoid treating a small sample as proof.
- Promotion requires explicit owner approval. Passing these gates does not guarantee future profitability and does not authorise live trading.

**Mandatory strategy report**
- Net and benchmark-relative returns; maximum drawdown; volatility; Sharpe and Sortino ratios with calculation conventions; profit factor; win rate; average win/loss; trade count; average holding period; turnover; costs and slippage; exposure; and performance by market regime and validation window.
- Show benchmark series, strategy series, date range, data source, strategy/code version and assumptions.
- Report failed tests and operational incidents alongside successful results. Do not rank strategies on win rate alone.

## 3. Risk dimensions

The Risk Wall must eventually evaluate, at minimum:
- Per-order notional and quantity.
- Per-instrument position and concentration.
- Sector and correlated exposure.
- Total gross and net exposure.
- Available cash, margin and buying power.
- Daily realised and unrealised loss.
- Drawdown and consecutive-loss controls.
- Stop/exit instruction presence and validity, where applicable.
- Price, quote and portfolio-data freshness.
- Market session and instrument trading status.
- Maximum open orders and positions.
- Duplicate-order/idempotency detection.
- Broker/simulator health and reconciliation status.

Any additional numbers or changes to approved limits require explicit owner approval before implementation.

## 4. PASS / CUT / FAIL semantics

- **PASS:** The proposed order satisfies every required check without modification.
- **CUT:** The proposed size or exposure is reduced by deterministic rules, and the resulting order passes all checks. The reduction and reason are recorded.
- **FAIL:** The proposal is rejected. No order is created.

No warning-only result may silently become a PASS. Unknown states are FAIL.

## 5. Loss measurement

Daily loss and drawdown controls must explicitly define valuation timestamp/timezone, starting equity, deposits/withdrawals, realised and unrealised P&L, fees/taxes, open positions, corporate actions and reset behaviour. A process restart must not reset loss controls.

## 6. Kill switch

The kill switch should block new order intents, cancel eligible pending orders through a separately controlled path, alert the operator, preserve audit evidence and require explicit human acknowledgement before re-enabling.

Trigger examples include stale data, repeated losses, unexpected order states, broker disconnection, reconciliation failure, abnormal price moves or audit-storage failure.

A kill switch does not automatically guarantee that open positions are closed. Position liquidation is a separate policy.

## 7. Human approval

Human approval is required for:
- Investment Desk portfolio changes and rebalancing.
- Risk-policy changes and numerical limits.
- Strategy promotion.
- Enabling a new instrument universe.
- Enabling any broker connection.
- Any live-trading capability.
- Restart after a critical safety halt, where defined by incident policy.

Approval records identify the person, time, scope, policy version and relevant artefacts.

## 8. Testing requirements

Risk controls require boundary tests, invariant/property tests, fault injection, restart and duplicate-message tests, reconciliation tests and proof that AI-generated text cannot alter control configuration.

## 9. India-specific compliance review

Before any real-market deployment in India, obtain a current review of applicable SEBI, exchange, broker, tax, data-use and algorithmic-trading requirements. Requirements depend on the user, broker, strategy, infrastructure and execution model. This document is not legal or tax advice.

No live deployment is authorised by this document.
