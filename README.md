# VTR Trading Desk

**AI thinks. Code validates. Risk controls. Humans decide.**

VTR Trading Desk is a private, AI-assisted, auditable platform for investment portfolio decision support and systematic trading research. It has separate Investment and Trading desks and supports swing and positional strategy research.

**Current production version:** `0.1.0`  
**Target:** `1.0.0` private self-consumption release on 2027-01-01; readiness target 2026-12-31. See the [dated delivery plan](docs/roadmap/v1.0-self-consumption-plan.md).

Preview now supports HDFC statement import, exact ISIN-based AI cost-basis reconciliation and display of average cost/invested value/provisional P&L for 19 holdings. AI-derived cost basis remains explicitly unverified. Production has not yet received these Preview changes.

## Product direction

HDFC SKY remains the broker and statement source. VTR is intended to add value through independent portfolio intelligence, strategy screening, reproducible backtesting, risk-policy oversight and source-grounded AI research/explanations—not by duplicating broker quote/order screens.

The confirmed AI direction is **hybrid**: deterministic code owns prices, indicators, strategy rules, sizing, backtests and risk controls. AI works asynchronously for research, synthesis and explanation. No language model sits in the time-critical price, risk or order-execution path.

## Operating mandates

| Desk | Mandate | Authority |
|---|---|---|
| Investment Desk | Long-term portfolio monitoring, company research, allocation, concentration and proposed rebalancing | Read-only initially; human approval for every portfolio action |
| Trading Desk | Systematic swing and positional strategy research, backtesting and paper trading | No live orders |

The desks share approved reference data but keep separate ledgers, capital, positions, P&L and risk budgets. Aggregate exposure may be displayed for oversight.

## Guiding principles

1. **No AI authority over money.** AI may research and propose; deterministic code enforces controls.
2. **Human approval by default.** No portfolio action or order without explicit authorisation.
3. **Evidence before opinions.** Decisions carry sources, timestamps, assumptions and provenance.
4. **Test before trust.** Strategies require realistic costs, out-of-sample validation and paper evidence.
5. **Fail closed.** Missing, stale, inconsistent or unverifiable critical input blocks action.
6. **Auditable by design.** Decisions, inputs, versions and outcomes are reproducible.
7. **Model-agnostic.** AI providers are replaceable; core controls do not depend on a model vendor.
8. **Capital preservation first.** Reject unsafe opportunities rather than maximise trading frequency.
9. **AI is not a tick processor.** Deterministic code handles prices, signals, risk and execution.

## Architecture direction

- **Investment Intelligence:** reconciled portfolio, cost basis, P&L, concentration and research.
- **Quant Engine / Lab:** deterministic indicators, strategy logic and backtesting.
- **Risk Wall:** deterministic limits and fail-closed decisions.
- **AI Copilot:** sourced briefings, explanations, news/filing analysis and portfolio diagnostics; advisory only.
- **Paper Engine:** separate Swing/Positional ledgers and simulated execution after runtime readiness gates.

## Phased delivery and release

See [Phased Delivery Roadmap](docs/roadmap/phases.md), [dated v1.0 plan](docs/roadmap/v1.0-self-consumption-plan.md), [Project Status](docs/PROJECT_STATUS.md), [Backlog](docs/BACKLOG.md), [Production Readiness Status](docs/production-readiness/status.md) and [Checklist](docs/production-readiness/checklist.md).

## Important boundaries

V1.0 is intended for private self-consumption, not public SaaS or live trading. No broker order integration or AI execution authority is in scope. For owner-only private use, Upstox is the selected market-data API using the read-only Analytics Token; no OAuth app is required for initial market-data access. Its data cannot be displayed to or redistributed to other users. NSE website scraping is prohibited and excluded. Automated daily ingestion is not yet operational; see the [market-data decision](docs/market-data/upstox-private-use-decision.md). Backtested performance does not guarantee future profitability.

## Development workflow

Documentation and source live in GitHub. `preview` is development and `main` is production. Use issues and pull requests for meaningful changes, keep CI green, and update VERSION/CHANGELOG/dashboard identity only for a production release. Never commit secrets or personal portfolio data.
