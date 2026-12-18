# VTR Trading Desk

**AI thinks. Code validates. Risk controls. Humans decide.**

VTR Trading Desk is an AI-assisted, auditable platform for investment portfolio decision support and systematic trading research. It has two separate operating desks—Investment and Trading—and supports swing and positional strategy research. It separates probabilistic AI work (research, coordination and critique) from deterministic software (market-data processing, signal calculation, backtesting, risk enforcement and order execution).

The confirmed AI direction is **hybrid**: prefer self-hosted/open-weight inference where it meets measured quality and operational needs, with approved cloud AI providers available as a controlled fallback. No language model sits in the time-critical price, risk or order-execution path.

The project will be developed incrementally, beginning with research and progressing through historical validation and paper trading. Live trading is explicitly out of scope until the system demonstrates robust, independently reproducible results and all operational, broker and regulatory requirements have been reviewed.

> **Current status:** Documentation and architecture definition. No trading engine, strategy, broker integration or automated execution is currently implemented.

## Guiding principles

1. **No AI authority over money.** AI agents may research and propose; deterministic code enforces controls.
2. **Human approval by default.** No live order may be sent without an explicitly authorised workflow.
3. **Evidence before opinions.** Every idea must carry sources, timestamps, assumptions and data provenance.
4. **Test before trust.** Strategies must survive realistic costs, out-of-sample validation and paper trading.
5. **Fail closed.** Missing, stale, inconsistent or unverifiable data must block action.
6. **Auditable by design.** Decisions, inputs, versions, overrides, orders and outcomes must be reproducible.
7. **Model-agnostic.** AI providers are replaceable; core rules and controls must not depend on a model vendor.
8. **Capital preservation first.** The system is designed to reject bad or unsafe opportunities, not maximise trading frequency.
9. **AI is not a tick processor.** Deterministic code handles prices, signals, risk and execution; AI works asynchronously on research and analysis.

## Operating desks

| Desk | Mandate | Separation |
|---|---|---|
| Investment Desk | Holdings, allocation, portfolio research and proposed rebalancing | Own ledger, mandate, risk budget and performance attribution |
| Trading Desk | Systematic swing and positional strategy research and paper trading | Separate strategy capital, positions, risk budgets and performance attribution |

The desks may share approved market/reference data, but must not silently share capital, positions or performance records.

## AI and quantitative architecture

- **Hybrid Model Gateway:** self-hosted/open-weight inference where suitable; controlled cloud fallback.
- **Chief, Scout and Judge:** AI-assisted coordination, research and challenge.
- **Lab:** deterministic Python backtesting and statistical evaluation.
- **Quant Engine:** deterministic indicators and strategy signals.
- **Risk Wall:** deterministic PASS/CUT/FAIL controls.
- **Engine:** controlled paper order lifecycle and reconciliation.

AI inference is asynchronous. A model timeout or outage must not prevent deterministic risk controls from operating safely.

See [Architecture Overview](docs/architecture/overview.md) and [M0.2 Requirements](docs/roadmap/m0-2-requirements-and-decisions.md).

## Development approach: GitHub-first

The project is designed to be developed primarily through GitHub:

- Documentation and decisions are maintained as Markdown in this repository.
- Changes are made through GitHub web editing, GitHub-integrated tools or pull requests.
- GitHub Issues track work and acceptance criteria.
- GitHub Actions provide automated checks and tests as code is introduced.
- GitHub-hosted development environments or CI runners are preferred over a personal local machine.
- Secrets must be stored in GitHub environment/repository secrets or an approved external secret manager, never committed.
- A local environment is not a prerequisite for documentation and early design phases.

GitHub Actions is not intended to be a permanent 24/7 trading or inference host. Persistent workloads will be evaluated when needed.

## Phased roadmap

| Phase | Name | Outcome | Trading authority |
|---|---|---|---|
| 0 | Foundation | Requirements, architecture, governance and GitHub workflow | None |
| 1 | Research Desk | Sourced research, AI evaluation and auditable reports | None |
| 2 | Validation Lab | Reproducible swing/positional backtesting | None |
| 3 | Paper Trading | Risk Wall and Engine operate against a paper account | Paper only |
| 4 | Controlled Live Pilot | Carefully limited broker integration after formal gates | Explicitly approved, tightly constrained |

## Repository map

- `docs/architecture/` — system context, component boundaries and data flow
- `docs/governance/` — safety, risk, security and operating rules
- `docs/roadmap/` — phases, milestones and acceptance gates
- `docs/decisions/` — architecture decision records (ADRs)
- `docs/operations/` — deployment, monitoring and incident procedures
- `docs/research/` — research methodology and data-quality standards

## Important boundary

This repository is an engineering project, not a promise of returns or a recommendation to trade. Backtested performance does not guarantee future results. No live trading should be enabled until the relevant broker, exchange, legal, tax, security and regulatory requirements have been independently checked for the intended market and operating model.

## Getting started

1. Read [Project Charter](docs/PROJECT_CHARTER.md).
2. Review [Architecture Overview](docs/architecture/overview.md).
3. Review [Risk and Safety Principles](docs/governance/risk-and-safety.md).
4. Follow the [Roadmap](docs/roadmap/phases.md).
5. Check open GitHub Issues for the next approved work item.
