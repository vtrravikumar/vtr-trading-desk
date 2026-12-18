# Architecture Overview

**Status:** Proposed architecture — Phase 0. Owner decisions recorded: two operating desks, swing and positional horizons, and hybrid AI inference.

## 1. Architecture goals

- Keep AI tasks separate from deterministic financial calculations.
- Make every boundary explicit and independently testable.
- Ensure there is no path from an AI agent directly to broker execution.
- Preserve complete, timestamped audit records.
- Permit components and AI providers to be replaced without rewriting the whole platform.
- Support both self-hosted model inference and cloud AI providers behind one controlled interface.
- Support swing and positional strategies without mixing their performance or risk budgets.

## 2. Logical architecture

```mermaid
flowchart TD
    H[Human Operator] --> C[Chief / Orchestrator]
    C --> MG[Model Gateway]
    MG --> OM[Self-hosted Open-weight Model]
    MG --> CM[Cloud AI Provider - controlled fallback]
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
    MD[Validated Market Data] --> Q[Deterministic Quant / Signal Engine]
    Q --> R
```

The diagram is logical, not a deployment diagram. Components may initially be simple modules or workflows rather than separate network services. AI inference is asynchronous and does not sit in the critical path from market data to risk checks or order handling.

## 3. Operating desks and horizons

### Investment Desk
- Analyses holdings, cash, allocation, concentration, portfolio drift and longer-term research.
- Produces explanations and proposed rebalancing actions.
- Requires human approval for portfolio changes.
- Maintains its own portfolio ledger and performance attribution.

### Trading Desk
- Supports two strategy horizons:
  - **Swing:** multi-session trades, typically held for days to weeks.
  - **Positional:** trades held for weeks to months.
- These are working definitions; exact holding-period boundaries will be specified per strategy.
- Each strategy has explicit entry/exit rules, benchmark, costs, capital allocation and risk budget.
- Swing and positional results are reported separately, even when they share market data.
- Intraday/tick-level strategies are not part of the initial scope.

The two desks may share approved reference data and research infrastructure but must not silently share capital, positions, P&L or risk limits.

## 4. AI Model Gateway

All language-model calls go through a provider-neutral gateway. Agents request a capability, not a vendor-specific model.

### Preferred operating mode
- Use a self-hosted open-weight model for routine research and structured extraction when its measured quality is adequate.
- Use an approved cloud model as an explicit fallback for tasks where local model quality, context capacity or availability is insufficient.
- Keep model/provider configuration, prompt versions, token usage, latency, errors and routing decisions auditable.
- Validate all model outputs against strict schemas before downstream use.
- Treat model output as untrusted; never grant a model broker credentials or authority to change risk policy.

### Offline does not mean market-data disconnected
A self-hosted model can run on infrastructure we control while a separate, permissioned data service retrieves market prices, filings and news. The model itself need not receive every market tick.

### Latency boundary
- No LLM call for every price tick.
- Market-data ingestion, indicators, signal generation, position sizing, Risk Wall checks and Engine order-state transitions are deterministic code.
- AI analyses periodic summaries, events, research packets and strategy reports asynchronously.
- The quant/risk/execution path must remain safe when every AI provider is unavailable or slow.

### Model evaluation
Choose models using representative project tasks and measured results: factual accuracy, extraction accuracy, unsupported-claim rate, schema validity, latency, cost, repeatability and privacy constraints. Do not choose solely on generic benchmarks or persuasive explanations.

## 5. Component responsibilities

### Chief
- Accepts operator requests and reads versioned project/market rules.
- Breaks work into bounded tasks and delegates them.
- Tracks task state and assembles a concise report.
- Uses the Model Gateway; must not fabricate evidence or change system policy.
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

### Quant / Signal Engine
- Processes validated market data and computes indicators and strategy rules deterministically.
- Supports strategy-specific schedules and horizons.
- Emits versioned signal candidates, not broker orders.
- Does not require an LLM response to operate.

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

## 6. Data and trust boundaries

Treat all external and model-provided content as untrusted input, including:
- News articles and websites.
- Filings and issuer announcements.
- Market-data feeds.
- AI-generated summaries, classifications and recommendations.
- Broker responses and webhooks.

Validate schemas, timestamps, symbols, units, currency, market sessions and data provenance at ingestion. Never execute instructions embedded in external content.

## 7. Core records

The first implementation should define versioned schemas for:

- `ResearchIdea`: idea ID, instrument, thesis, direction, horizon, evidence references, created time and expiry.
- `EvidenceItem`: source, source type, URL/document ID, event time, publication time, retrieval time, excerpt/hash and reliability notes.
- `Judgement`: idea ID/version, verdict, checks, rejection reasons and judge version.
- `BacktestRun`: dataset/version, strategy/version, parameters, cost model, time range, split method, metrics and artefact references.
- `RiskDecision`: proposed order, portfolio snapshot, rule-set version, input freshness and PASS/CUT/FAIL outcome.
- `OrderIntent`: unique idempotency key, approval reference, instrument, side, quantity, order type and lifecycle status.
- `AuditEvent`: actor/component, event type, timestamp, correlation ID, input/output references and version identifiers.
- `ModelInvocation`: provider/model, model and prompt version, task, routing reason, latency, usage/cost, validation result and output reference.

Sensitive credentials and personal data must not be embedded in these records.

## 8. Failure behaviour

- Missing or stale critical data: block the workflow.
- Unknown instrument or unsupported market state: reject.
- Conflicting position snapshots: stop order creation and reconcile.
- AI timeout or malformed output: mark task failed; do not infer approval.
- Cloud fallback unavailable: defer or fail the AI task; deterministic quant/risk/execution services remain operational.
- Risk service unavailable: no order.
- Broker/simulator timeout: query and reconcile before retrying; never blindly resubmit.
- Audit storage unavailable: stop state-changing operations.

## 9. Deployment evolution

Phase 1 may run as scheduled GitHub Actions jobs for bounded research workflows, subject to provider terms, runtime limits and secret isolation. Self-hosted inference may initially be evaluated through a temporary or on-demand hosted environment; do not pay for always-on GPU capacity before measuring workload and quality.

Phase 2 can use Actions for reproducible batch tests and store reports as workflow artefacts.

Phase 3 will likely need an always-on hosted service or a paper-trading platform with reliable scheduling, persistent state, monitoring and secure broker/simulator connectivity. This is a deliberate infrastructure decision, not assumed to be solved by GitHub.

## 10. Decisions still open

- Initial exchange, market and instrument universe.
- Data providers and licensing.
- Broker/simulator and paper-trading approach.
- Exact strategy definitions, holding-period thresholds and risk budgets.
- AI model candidates and evaluation dataset.
- Model hosting and cloud fallback policy details.
- Persistence and hosting choices.
- Portfolio/risk limits and their units.
- Alerting and incident response channel.
