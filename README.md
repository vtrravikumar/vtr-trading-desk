# VTR Trading Desk

**AI thinks. Code validates. Risk controls. Humans decide.**

VTR Trading Desk is an AI-assisted, auditable trading research and execution platform. It separates probabilistic AI work (research, coordination and critique) from deterministic software (backtesting, risk enforcement and order execution).

The project will be developed incrementally, beginning with a research desk and progressing through historical validation and paper trading. Live trading is explicitly out of scope until the system demonstrates robust, independently reproducible results and all operational, broker and regulatory requirements have been reviewed.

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

## Proposed system at a glance

| Component | Responsibility | Authority |
|---|---|---|
| Chief | Orchestrates requests and delegates work | Cannot approve or execute trades |
| Scout | Finds and structures research ideas | Cannot approve or execute trades |
| Judge | Challenges evidence and rejects weak ideas | Cannot edit source ideas or execute |
| Lab | Runs deterministic Python tests | Reports measured results only |
| Risk Wall | Enforces position, portfolio and operational limits | May pass, reduce or reject; never increase risk |
| Engine | Processes approved signals and manages orders | Only acts after risk checks and required human approval |
| Portfolio Manager (planned) | Tracks positions, cash, exposure and allocation | Read-only initially; risk inputs later |

The proposed workflow is:

`Research → Challenge → Validate → Risk Check → Human Approval → Paper Execution → Reconcile`

See [the architecture](docs/architecture/overview.md) for details.

## Development approach: GitHub-first

The project is designed to be developed primarily through GitHub:

- Documentation and decisions are maintained as Markdown in this repository.
- Changes are made through GitHub web editing, GitHub-integrated tools or pull requests.
- GitHub Issues track work, decisions and acceptance criteria.
- GitHub Actions will provide automated checks and tests as code is introduced.
- GitHub-hosted development environments or CI runners will be preferred over a personal local machine.
- Secrets must be stored in GitHub environment/repository secrets or an approved external secret manager, never committed.
- A local environment is not a prerequisite for the documentation and early design phases.

Some future activities—especially broker connectivity, live market-data integration and long-running paper-trading services—may require hosted infrastructure and accounts outside GitHub. We will identify those requirements before adopting them. GitHub Actions is not intended to be a permanent 24/7 trading host.

## Phased roadmap

| Phase | Name | Outcome | Trading authority |
|---|---|---|---|
| 0 | Foundation | Requirements, architecture, governance and GitHub workflow | None |
| 1 | Research Desk | Chief, Scout and Judge produce sourced research reports | None |
| 2 | Validation Lab | Reproducible backtesting and out-of-sample evaluation | None |
| 3 | Paper Trading | Risk Wall and Engine operate against a paper account | Paper only |
| 4 | Controlled Live Pilot | Carefully limited broker integration after formal gates | Explicitly approved, tightly constrained |

Each phase has entry/exit criteria. A phase does not advance merely because code runs; it advances when evidence and review demonstrate that its acceptance criteria are met.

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
