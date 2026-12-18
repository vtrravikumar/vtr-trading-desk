# ADR 0004: Separate Investment and Trading Operating Mandates

- **Status:** Accepted as operating direction; numeric limits remain open
- **Date:** 2026-12-18
- **Decision owner:** Project owner

## Context

VTR Trading Desk is intended to support both long-term portfolio decision support and systematic swing/positional trading. These activities have different objectives, time horizons, capital, accounting and risk requirements.

## Decision

Adopt two separate mandates, documented in [Operating Mandates](../mandates/operating-mandates.md):

1. **Investment Desk:** read-only portfolio monitoring, company research, allocation analysis, watchlists and proposed rebalancing. No portfolio action without explicit human approval.
2. **Trading Desk:** systematic strategy research, backtesting and paper trading across separately identified swing and positional strategies. No live orders in Phases 0–3.

The owner has previously stated medium risk tolerance, a mid-to-long-term investment horizon, a preference for separating core and tactical holdings, interest in cyclical sectors, and initial concentration review thresholds of 10% per name and 30% per sector. Those thresholds are recorded as review/alert triggers, not automatic sell instructions; calculation conventions and continued applicability require confirmation.

The two desks may share approved reference data but maintain separate ledgers, capital allocations, positions, P&L, mandates and risk budgets. Aggregate exposure may be displayed for oversight.

## Consequences

- Separate domain models and ledgers are required.
- Investment Desk begins read-only.
- Trading Desk capital and numerical risk limits remain unset until explicitly approved.
- All actions and lifecycle transitions require an attributable audit record.
- AI cannot approve trades, alter limits or bypass deterministic controls.
- This ADR does not authorise live trading.

## Revisit when

The initial instrument universe, portfolio exposure methodology and Trading Desk numerical risk policy are approved.
