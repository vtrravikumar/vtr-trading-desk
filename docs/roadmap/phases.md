# Phased Delivery Roadmap

The project advances through evidence-based gates. A phase may be paused, revised or abandoned if its criteria are not met.

## Phase 0 — Foundation

**Status: In progress**

Deliverables:
- Project charter and scope.
- Architecture and component boundaries.
- Risk and safety principles.
- Initial data, audit and security standards.
- GitHub-first development workflow.
- Decision log and issue-based backlog.
- Separate Investment and Trading Desk mandates.
- Swing and positional horizon definitions at strategy level.
- Provider-neutral hybrid AI architecture and latency boundary.

Exit criteria:
- Initial market and instrument scope agreed.
- Research-only operating model agreed.
- Architecture and safety policy reviewed.
- First implementation issues have acceptance criteria.
- No unresolved ambiguity about the prohibition on live trading in early phases.

## Phase 1 — Research Desk

Deliverables:
- Chief orchestration workflow.
- Scout research workflow using approved sources.
- Judge challenge/verdict workflow.
- Versioned research idea and evidence schemas.
- Source/time provenance and audit records.
- Provider-neutral Model Gateway with at least one initial inference provider.
- Evaluation harness comparing self-hosted and cloud models on representative tasks.
- Daily research report.

Constraints:
- Read-only research; no orders.
- No claim that a research signal is profitable.
- AI output is validated against schemas and treated as untrusted.
- AI inference is asynchronous; no LLM in the price-tick, risk or execution path.

Exit criteria:
- Repeated research runs produce complete, traceable records.
- Unsupported claims and missing sources are explicitly surfaced.
- Judge can reject ideas with structured reasons.
- Failures/timeouts do not produce implied approval.
- Operator can reproduce a report from stored inputs and versions.
- Model routing, quality, latency and cost are measured rather than assumed.

## Phase 2 — Validation Lab

Deliverables:
- Deterministic strategy interface for swing and positional horizons.
- Data ingestion and quality checks.
- Historical simulation engine.
- Brokerage, fees, taxes, slippage and impact assumptions as appropriate.
- Train/development and untouched out-of-sample evaluation.
- Walk-forward and regime analysis.
- Reproducible reports and artefact storage.

Exit criteria:
- No look-ahead or survivorship leakage in the supported data workflow.
- Data and strategy versions are recorded.
- Costs and assumptions are explicit.
- Independent reruns reproduce results within defined tolerances.
- Strategy evaluation includes drawdown, turnover, exposure and risk-adjusted metrics, not just return.
- Swing and positional performance are separately reported.
- Holdout data has not been repeatedly used to tune the strategy.

## Phase 3 — Paper Trading

Deliverables:
- Deterministic Risk Wall.
- Paper execution adapter.
- Order lifecycle and idempotency.
- Position/cash ledger and reconciliation.
- Kill switch and operator alerts.
- Monitoring, restart and incident procedures.
- AI-independent operation of signal, risk and execution services.

Exit criteria:
- Risk tests pass, including fault injection.
- No duplicate orders during retries/restarts.
- All paper orders and fills reconcile.
- Stale data, service loss and unknown order status fail safely.
- Paper operation spans sufficiently varied market conditions, with duration and sample size agreed before the test.
- Results and operational incidents are reviewed.

## Phase 4 — Controlled Live Pilot

**Not authorised or scheduled. Requires a separate explicit decision.**

Prerequisites:
- Current legal/regulatory/broker review for intended deployment.
- Broker permissions and approved integration.
- Independent security review and credential isolation.
- Approved numerical risk policy and capital limits.
- Manual approval and emergency procedures.
- Evidence from sufficiently long paper operation.
- Tested monitoring, audit, reconciliation and recovery.
- Explicit owner sign-off.

The first live pilot, if ever approved, must be small, constrained, observable and easy to stop. Passing earlier phases does not automatically approve this phase.


## Proposed Phase A — VTR Assets Desk household wealth foundation

**Status: Architecture proposed; implementation not started.** This workstream is additive to the existing Trading Desk roadmap and must not interrupt current Investment Desk correctness work.

1. **A0 — Architecture/data contracts:** approve ADR-001; define owner attribution, asset identity, lifecycle events, immutable valuation observations, expense history, source/import provenance, update cadence, freshness and no-double-counting rules.
2. **A1 — Household foundation:** asset registry, Ravi/Pragati owner records (Ravi sole operator), consolidated dashboard, data-quality and review-due views.
3. **A2 — Jewellery:** review/import item-level gold, silver and diamond history; retain exchanged records as historical; distinguish purchase, market and realisable values.
4. **A3 — Real Estate:** property register plus acquisition/setup costs, improvements, maintenance/CAM, electricity bills/consumption and linked movable assets. Historical TCO is not market value.
5. **A4 — Financial assets:** cash/bank balances, FDs, insurance and retirement assets with suitable update schedules and value semantics.
6. **A5 — Consolidated wealth:** liabilities, liquidity bands, historical snapshots, owner/class allocation and reconciliation.
7. **A6 — Wealth Intelligence:** read-only AI explanations after deterministic accounting and source-quality foundations are accepted.

**Cross-cutting rule:** each asset or valuation series declares its refresh cadence and method. Preserve original historical observations; append new values rather than overwriting. A missed update marks data stale/overdue; never fabricate a refreshed value. Provider-driven updates require approved sources and rights. Preview-first implementation; no personal-data transfer, Production migration or provider activation without separate explicit approval.
