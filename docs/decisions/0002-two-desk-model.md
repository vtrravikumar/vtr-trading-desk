# ADR 0002: Separate Investment and Trading Desks

- **Status:** Accepted
- **Date:** 2026-12-18
- **Decision owner:** Project owner

## Context

The project will support both long-term portfolio management and systematic trading research. These activities have different objectives, holding periods, accounting, risk limits and approval requirements.

## Decision

Create two separate operating desks:

1. **Investment Desk** — portfolio visibility, allocation, concentration, research and proposed rebalancing.
2. **Trading Desk** — systematic strategy discovery, backtesting, paper trading and (only after separate approval) controlled execution.

They may share approved reference data and infrastructure, but must maintain separate mandates, capital/position ledgers, performance attribution and risk budgets. The Risk Wall may consider aggregate exposure across both desks where reliable data is available.

HDFC SKY is the first broker integration candidate. Begin with a read-only portfolio connector, subject to official API permissions and account eligibility. No broker order capability is enabled by this decision.

## Consequences

- Requires desk identity and ledger separation in core data models.
- Portfolio-level exposure must be visible without conflating strategy P&L.
- Broker integration is isolated behind an adapter.
- Live trading remains prohibited until explicit phase and compliance approval.
