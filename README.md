# VTR Trading Desk

**AI thinks. Code validates. Risk controls. Humans decide.**

VTR Trading Desk is an AI-assisted, auditable platform for investment portfolio decision support and systematic trading research. It has two separate operating desks—Investment and Trading—and supports swing and positional strategy research.

The confirmed AI direction is **hybrid**: prefer self-hosted/open-weight inference where it meets measured quality and operational needs, with approved cloud AI providers available as a controlled fallback. No language model sits in the time-critical price, risk or order-execution path.

The project will progress from read-only portfolio visibility and research to historical validation and paper trading. Live trading is explicitly out of scope until robust evidence and all operational, broker and regulatory requirements have been reviewed.

 > **Current status:** Version `0.1.0` is deployed as a dashboard and engineering foundation. Deterministic market-data/indicator and backtesting cores, strategy configuration, contract validation and a D1 portfolio schema are implemented. Portfolio analytics and secure ingestion are still in progress; no provider feed, activated strategy, broker order integration or live trading is present.

## Operating mandates

| Desk | Mandate | Authority |
|---|---|---|
| Investment Desk | Long-term portfolio monitoring, company research, allocation, concentration and proposed rebalancing | Read-only initially; human approval for every portfolio action |
| Trading Desk | Systematic swing and positional strategy research, backtesting and paper trading | No live orders in Phases 0–3 |

The desks may share approved market/reference data but keep separate ledgers, capital, positions, P&L and risk budgets. Aggregate exposure may be displayed for oversight.

See [Operating Mandates](docs/mandates/operating-mandates.md), [ADR 0004](docs/decisions/0004-separate-operating-mandates.md) and [M0.4 AI Signal Research and Validation](docs/research/ai-signal-research-and-validation.md) and [Market Data and Liquidity Policy](docs/research/market-data-and-liquidity-policy.md).

## Guiding principles

1. **No AI authority over money.** AI agents may research and propose; deterministic code enforces controls.
2. **Human approval by default.** No portfolio action or live order without explicit authorisation.
3. **Evidence before opinions.** Every idea must carry sources, timestamps, assumptions and data provenance.
4. **Test before trust.** Strategies must survive realistic costs, out-of-sample validation and paper trading.
5. **Fail closed.** Missing, stale, inconsistent or unverifiable critical input must block action.
6. **Auditable by design.** Decisions, inputs, versions, overrides, orders and outcomes must be reproducible.
7. **Model-agnostic.** AI providers are replaceable; core rules and controls do not depend on a model vendor.
8. **Capital preservation first.** The system is designed to reject unsafe opportunities, not maximise trading frequency.
9. **AI is not a tick processor.** Deterministic code handles prices, signals, risk and execution; AI works asynchronously.

## AI and quantitative architecture

- **Hybrid Model Gateway:** self-hosted/open-weight inference where suitable; controlled cloud fallback.
- **Chief, Scout and Judge:** AI-assisted coordination, research and challenge.
- **Lab:** deterministic Python backtesting and statistical evaluation.
- **Quant Engine:** deterministic indicators and strategy signals.
- **Risk Wall:** deterministic PASS/CUT/FAIL controls.
- **Engine:** controlled paper order lifecycle and reconciliation.

## Development approach: GitHub-first

Documentation, decisions and source live in GitHub. Issues track work; pull requests review meaningful changes; GitHub Actions run automated checks. GitHub-hosted development environments are preferred over requiring a personal local machine.

GitHub Actions is not a permanent 24/7 trading or inference host. Persistent workloads will be evaluated when needed. Secrets must never be committed.

## Phased roadmap

| Phase | Name | Outcome | Trading authority |
|---|---|---|---|
| 0 | Foundation | Requirements, mandates, architecture and governance | None |
| 1 | Research Desk | Sourced research and read-only portfolio analysis | None |
| 2 | Validation Lab | Reproducible swing/positional backtesting | None |
| 3 | Paper Trading | Risk Wall and Engine against a paper account | Paper only |
| 4 | Controlled Live Pilot | Carefully limited broker integration after formal gates | Separate explicit approval |

## Repository map

- `docs/mandates/` — Investment and Trading Desk operating mandates
- `docs/architecture/` — system context, component boundaries and data flow
- `docs/governance/` — safety, risk, security and operating rules
- `docs/roadmap/` — phases, milestone roadmap and acceptance gates
- `docs/PROJECT_STATUS.md` — current verified delivery status
- `docs/BACKLOG.md` — prioritised engineering backlog
- `CHANGELOG.md` and `VERSION` — production release history and current version
- `docs/decisions/` — architecture decision records
- `docs/integrations/` — broker integration notes
- `docs/research/` — research methodology, AI signal validation and data-quality standards

## Important boundary

This is an engineering project, not a promise of returns or a recommendation to trade. Backtested performance does not guarantee future profitability. No live trading should be enabled until current legal, tax, broker, exchange and security requirements have been independently checked.

## Getting started

1. Read [Project Charter](docs/PROJECT_CHARTER.md).
2. Review [Operating Mandates](docs/mandates/operating-mandates.md).
3. Review [Architecture Overview](docs/architecture/overview.md).
4. Review [Risk and Safety Principles](docs/governance/risk-and-safety.md).
5. Follow the [Roadmap](docs/roadmap/phases.md).
