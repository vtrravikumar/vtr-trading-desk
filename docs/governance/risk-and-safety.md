# Risk and Safety Principles

**Status:** Design policy for all phases. Numerical Trading Desk limits remain to be approved.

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

### Trading Desk
- Initial paper-trading virtual capital is ₹2,50,000 total (owner-approved 2026-12-18); this is simulation capital only, not live/funded capital.
- Owner approved an equal starting allocation: ₹1,25,000 to Swing and ₹1,25,000 to Positional.
- Every strategy has a separate virtual allocation and risk budget within its strategy-family allocation.
- Swing and positional strategies have separate limits and performance reporting.
- Numerical risk limits within each allocation are not yet approved; no implementation may invent them.
- Any later change to the 50:50 family allocation requires explicit owner approval and documented evidence.
- Aggregate exposure may be monitored across both desks, while accounting and risk budgets remain separate.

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

Exact numbers and calculation conventions require explicit owner approval before paper trading.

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
