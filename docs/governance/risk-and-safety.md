# Risk and Safety Principles

**Status:** Design policy for all phases. Numerical limits remain to be approved.

## 1. Non-negotiable rules

1. AI output is never an executable instruction.
2. No agent may access broker credentials or change risk limits.
3. No order bypasses the Risk Wall.
4. No live order is permitted in Phases 0–3.
5. Missing, stale, inconsistent or untrusted critical input means FAIL.
6. The Risk Wall may reduce or reject a proposal, never increase its risk.
7. Every state-changing action must be attributable and auditable.
8. A kill switch must prevent new orders; cancellation and position handling must follow a separately tested incident policy.

## 2. Risk dimensions

The Risk Wall must eventually evaluate, at minimum:

- Per-order notional and quantity.
- Per-instrument position and concentration.
- Sector and correlated exposure.
- Total gross and net portfolio exposure.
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

## 3. PASS / CUT / FAIL semantics

- **PASS:** The proposed order satisfies every required check without modification.
- **CUT:** The proposed size or exposure is reduced by deterministic rules, and the resulting order passes all checks. The reduction and reason are recorded.
- **FAIL:** The proposal is rejected. No order is created.

No warning-only result may silently become a PASS. Unknown states are FAIL.

## 4. Loss measurement

Daily loss and drawdown controls must explicitly define:
- Valuation timestamp and timezone.
- Starting equity and treatment of deposits/withdrawals.
- Realised and unrealised P&L.
- Fees, taxes and other trading costs.
- Treatment of open positions and corporate actions.
- Behaviour across market holidays and restart/recovery.

Controls must not reset simply because a process restarts or a calendar boundary is crossed unless the policy explicitly defines the reset.

## 5. Kill switch

The kill switch should be able to:
- Block new order intents immediately.
- Cancel eligible pending orders through a separately controlled path.
- Raise an operator alert.
- Preserve state and audit evidence.
- Require explicit human acknowledgement before re-enabling.

Trigger examples include stale market data, repeated losses, unexpected order states, broker disconnection, reconciliation failure, abnormal price moves or audit-storage failure.

A kill switch does not automatically guarantee that open positions are closed. Position liquidation is a separate policy and must not be improvised during an incident.

## 6. Human approval

Human approval is required for:
- Risk-policy changes.
- Strategy promotion.
- Enabling a new instrument universe.
- Enabling any broker connection.
- Any live-trading capability.
- Restart after a critical safety halt, where defined by incident policy.

Approval records must identify the person, time, scope, policy version and relevant artefacts.

## 7. Testing requirements

Risk controls require:
- Unit tests at boundaries and just beyond boundaries.
- Property/invariant tests for exposure and sizing.
- Fault-injection tests for missing/stale data and service outages.
- Restart and duplicate-message tests.
- Reconciliation tests for partial fills, rejects and unknown order status.
- Proof that AI-generated text cannot alter control configuration.

## 8. India-specific compliance review

Before any real-market deployment in India, the project must obtain a current review of applicable SEBI, exchange, broker, tax, data-use and algorithmic-trading requirements. The rules may change and depend on the exact user, broker, strategy, infrastructure and execution model. This document is not legal or tax advice.

No live deployment is authorised by this document.
