# Architecture Overview

**Status:** Proposed architecture — Phase 0.

## 1. Architecture goals

- Keep AI tasks separate from deterministic financial calculations.
- Make every boundary explicit and independently testable.
- Ensure there is no path from an AI agent directly to broker execution.
- Preserve complete, timestamped audit records.
- Permit components to be replaced without rewriting the whole platform.

## 2. Logical architecture

```mermaid
flowchart TD
    H[Human Operator] --> C[Chief / Orchestrator]
    C --> S[Scout]
    C --> J[Judge]
    S --> E[Evidence and Idea Store]
    J --> E
    E --> L[Deterministic Lab]
    L --> R[Risk Wall]
    R --> A[Human Approval Gate]
    A --> X[Paper Trading Engine]
    X --> P[Portfolio and Reconciliation]
    P --> O[Audit Store and Monitoring]
    R --> O
    L --> O
```

The diagram is logical, not a deployment diagram. Components may initially be simple modules or workflows rather than separate network services.

## 3. Component responsibilities

### Chief
- Accepts operator requests and reads versioned project/market rules.
- Breaks work into bounded tasks and delegates them.
- Tracks task state and assembles a concise report.
- Must not fabricate evidence or change system policy.
- Has no broker credentials and cannot submit orders.

### Scout
- Searches approved news, filings and market-data sources.
- Creates structured ideas with source references and timestamps.
- Separates observed facts from hypotheses.
- Marks unavailable evidence as unavailable.
- Has no order or risk-policy permissions.

### Judge
- Independently challenges an idea and its evidence.
- Checks source independence, testability, novelty and known failure modes.
- Returns a structured verdict and reasons.
- Cannot rewrite the original idea, manipulate test results or execute.

### Lab
- Runs deterministic code against controlled datasets.
- Applies point-in-time data rules and realistic cost assumptions.
- Produces reproducible metrics, diagnostics and machine-readable results.
- Does not use an LLM to calculate or alter performance figures.

### Risk Wall
- Validates proposed paper orders against versioned controls.
- Checks sizing, daily loss, aggregate exposure, data freshness, stop/exit policy and operational health.
- May PASS, CUT or FAIL according to explicit rules.
- Must never increase the risk proposed by an upstream component.
- Fails closed when required inputs are missing or inconsistent.

### Engine
- Converts an approved, validated signal into a paper order.
- Enforces idempotency and order-state transitions.
- Records requests, acknowledgements, fills, rejects and cancellations.
- Reconciles broker/simulator state with the internal ledger.
- No live broker adapter is in scope before a separate approval gate.

### Portfolio Manager (planned)
- Maintains a consistent view of cash, positions, open orders, realised/unrealised P&L and exposures.
- Provides portfolio-level constraints to the Risk Wall.
- Is read-only in early phases; any later authority must be explicitly designed and tested.

## 4. Data and trust boundaries

Treat all external and model-provided content as untrusted input, including:
- News articles and websites.
- Filings and issuer announcements.
- Market-data feeds.
- AI-generated summaries, classifications and recommendations.
- Broker responses and webhooks.

Validate schemas, timestamps, symbols, units, currency, market sessions and data provenance at ingestion. Never execute instructions embedded in external content.

## 5. Core records

The first implementation should define versioned schemas for:

- `ResearchIdea`: idea ID, instrument, thesis, direction, horizon, evidence references, created time and expiry.
- `EvidenceItem`: source, source type, URL/document ID, event time, publication time, retrieval time, excerpt/hash and reliability notes.
- `Judgement`: idea ID/version, verdict, checks, rejection reasons and judge version.
- `BacktestRun`: dataset/version, strategy/version, parameters, cost model, time range, split method, metrics and artefact references.
- `RiskDecision`: proposed order, portfolio snapshot, rule-set version, input freshness and PASS/CUT/FAIL outcome.
- `OrderIntent`: unique idempotency key, approval reference, instrument, side, quantity, order type and lifecycle status.
- `AuditEvent`: actor/component, event type, timestamp, correlation ID, input/output references and version identifiers.

Sensitive credentials and personal data must not be embedded in these records.

## 6. Failure behaviour

- Missing or stale critical data: block the workflow.
- Unknown instrument or unsupported market state: reject.
- Conflicting position snapshots: stop order creation and reconcile.
- AI timeout or malformed output: mark task failed; do not infer approval.
- Risk service unavailable: no order.
- Broker/simulator timeout: query and reconcile before retrying; never blindly resubmit.
- Audit storage unavailable: stop state-changing operations.

## 7. Deployment evolution

Phase 1 may run as scheduled GitHub Actions jobs for bounded research workflows, subject to provider terms, runtime limits and secret isolation. GitHub Actions is not a guaranteed always-on service.

Phase 2 can use Actions for reproducible batch tests and store reports as workflow artefacts.

Phase 3 will likely need an always-on hosted service or a paper-trading platform with reliable scheduling, persistent state, monitoring and secure broker/simulator connectivity. This is a deliberate infrastructure decision, not assumed to be solved by GitHub.

## 8. Decisions still open

- Initial exchange, market and instrument universe.
- Data providers and licensing.
- Broker/simulator and paper-trading approach.
- Strategy types and holding periods.
- AI provider/model selection.
- Persistence and hosting choices.
- Portfolio/risk limits and their units.
- Alerting and incident response channel.
