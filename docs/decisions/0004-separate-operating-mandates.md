# ADR 0004: Separate Investment and Trading Operating Mandates

- **Status:** Accepted; M0.3 owner decisions and initial paper-trading risk limits recorded
- **Date:** 2026-12-18
- **Decision owner:** Project owner

## Context

VTR Trading Desk is intended to support both long-term portfolio decision support and systematic swing/positional trading. These activities have different objectives, time horizons, capital, accounting and risk requirements.

## Decision

Adopt two separate mandates, documented in [Operating Mandates](../mandates/operating-mandates.md):

1. **Investment Desk:** read-only portfolio monitoring, company research, allocation analysis, watchlists and proposed rebalancing. No portfolio action without explicit human approval.
2. **Trading Desk:** systematic strategy research, backtesting and paper trading across separately identified swing and positional strategies. No live orders in Phases 0–3.

The owner has confirmed retaining the 10% single-name and 30% sector review/alert thresholds. They are not automatic sell instructions. Core/Tactical classification is manual by the owner; AI may suggest but cannot change a classification without approval. The initial Trading Desk paper capital is ₹2,50,000 (simulated only), split equally: ₹1,25,000 Swing and ₹1,25,000 Positional. The initial universe is NSE-listed cash-equity shares and ETFs. Working holding periods are swing 3–20 trading days and positional 20–90 trading days; individual strategy rules still define exits and time stops. The owner also approved identical initial paper risk limits for each family: 0.5% risk per trade (₹625), 2% aggregate open stop risk (₹2,500), 1.5% daily loss (₹1,875), 3% weekly loss (₹3,750), 8% peak-to-trough drawdown (₹10,000), 20% maximum position notional (₹25,000), and five concurrent positions. These are simulation-only controls; stop gaps/slippage can cause larger losses, and live trading remains unauthorised.

The two desks may share approved reference data but maintain separate ledgers, capital allocations, positions, P&L, mandates and risk budgets. Aggregate exposure may be displayed for oversight.

## Consequences

- Swing and Positional use Nifty 500 TRI as the primary benchmark, with Nifty MidSmallcap 400 TRI as secondary market context and Nifty 50 TRI as a large-cap reference. ETF strategies also compare with their underlying index TRI where available.
- Historical, out-of-sample, walk-forward and paper-trading evidence gates are defined in the Operating Mandates and Risk and Safety policy. Promotion requires explicit owner approval.

- Separate domain models and ledgers are required.
- Investment Desk begins read-only.
- Trading Desk paper capital is set to ₹2,50,000, split equally between Swing and Positional. Initial numerical paper risk limits are recorded in the Operating Mandates and Risk and Safety policy; all are simulation-only.
- All actions and lifecycle transitions require an attributable audit record.
- AI cannot approve trades, alter limits or bypass deterministic controls.
- This ADR does not authorise live trading.

## Revisit when

The initial instrument universe, portfolio exposure methodology, family capital split, initial paper-trading risk policy, benchmarks and strategy-evidence gates are approved. Operational data conventions and provider permissions remain to be resolved.
