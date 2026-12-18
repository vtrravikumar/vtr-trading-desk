# ADR 0004: Separate Investment and Trading Operating Mandates

- **Status:** Accepted; M0.3 owner decisions recorded; detailed numerical risk limits remain open
- **Date:** 2026-12-18
- **Decision owner:** Project owner

## Context

VTR Trading Desk is intended to support both long-term portfolio decision support and systematic swing/positional trading. These activities have different objectives, time horizons, capital, accounting and risk requirements.

## Decision

Adopt two separate mandates, documented in [Operating Mandates](../mandates/operating-mandates.md):

1. **Investment Desk:** read-only portfolio monitoring, company research, allocation analysis, watchlists and proposed rebalancing. No portfolio action without explicit human approval.
2. **Trading Desk:** systematic strategy research, backtesting and paper trading across separately identified swing and positional strategies. No live orders in Phases 0–3.

The owner has confirmed retaining the 10% single-name and 30% sector review/alert thresholds. They are not automatic sell instructions; calculation conventions remain to be defined. Core/Tactical classification is manual by the owner; AI may suggest but cannot change a classification without approval. The initial Trading Desk paper capital is ₹2,50,000 (simulated only). The initial universe is NSE-listed cash-equity shares and ETFs. Working holding periods are swing 3–20 trading days and positional 20–90 trading days; individual strategy rules still define exits and time stops.

The two desks may share approved reference data but maintain separate ledgers, capital allocations, positions, P&L, mandates and risk budgets. Aggregate exposure may be displayed for oversight.

## Consequences

- Separate domain models and ledgers are required.
- Investment Desk begins read-only.
- Trading Desk paper capital is set to ₹2,50,000; per-strategy allocations and numerical risk limits remain unset until explicitly approved.
- All actions and lifecycle transitions require an attributable audit record.
- AI cannot approve trades, alter limits or bypass deterministic controls.
- This ADR does not authorise live trading.

## Revisit when

The initial instrument universe, portfolio exposure methodology and Trading Desk numerical risk policy are approved.
