# M0.2 — Trading Desk Requirements and Technology Decisions

**Status:** Owner decisions recorded; remaining technical choices open  
**Phase:** 0 — Foundation

This worksheet converts the initial reference architecture into explicit project decisions. Items marked **Proposed** are recommendations, not approved implementation requirements.

## 1. Initial scope

| Decision | Starting point | Status |
|---|---|---|
| Market | Indian listed markets | Proposed |
| Exchange | NSE first; BSE only where required | Proposed |
| Instruments | Liquid cash-equity shares and ETFs | Proposed |
| Derivatives | Excluded from initial scope | Proposed |
| Trading mode | Research → backtest → paper only | Agreed principle |
| Live execution | Out of scope until separate approval | Agreed principle |
| Trading horizons | Swing and positional, with separate strategy definitions | **Agreed** |
| Operating desks | Investment Desk + Trading Desk, with separate mandates and risk policies | **Agreed — Option 3** |
| AI approach | Hybrid: self-hosted/offline-capable models plus cloud AI fallback | **Agreed** |
| Initial broker | HDFC Securities / HDFC SKY as the first candidate integration | Agreed direction; API onboarding pending |

## 2. Candidate operating model

Start with a **daily research and end-of-day decision cycle**, rather than a 24/7 intraday system.

Reasons:
- Lower operational and data-quality complexity.
- More compatible with GitHub-hosted scheduled workflows in early research phases.
- Easier to inspect, reproduce and review.
- Avoids premature dependence on streaming data and always-on infrastructure.

Swing and positional strategies will both be supported, but must be separately identified and evaluated. Their holding periods, exit rules, benchmarks, turnover assumptions and risk budgets must not be blended into one performance result.

This is the initial operating cadence, not a permanent restriction. Faster strategies can be considered only after a separate data, latency, hosting and compliance assessment.

## 3. Technology direction

| Area | Initial preference | Decision criteria |
|---|---|---|
| Language | Python | Research ecosystem, testing and data analysis |
| Agent orchestration | Thin provider-agnostic interfaces | Avoid hard dependency on one model vendor |
| AI inference | Hybrid model gateway: self-hosted open-weight model where practical; cloud model as optional fallback | Quality, latency, privacy, cost and reliability |
| Data processing | Pandas initially; evaluate alternatives only if needed | Simplicity and reproducibility |
| Statistical/ML models | Conventional Python ML/statistical libraries where justified | Measurable predictive value; not confused with LLMs |
| Testing | pytest | Deterministic automated tests |
| CI | GitHub Actions | Runs on push and pull request |
| Development | GitHub web editor / Codespaces when needed | No local environment prerequisite |
| Persistence | Decide after Phase 1 data model is known | Durability, backup, audit and cost |
| Hosting | Defer until persistent inference or execution is required | Avoid premature infrastructure |
| Reporting | Markdown and machine-readable JSON/CSV artefacts | Easy inspection and reproducibility |

The model gateway must allow providers and models to be replaced without changing agent business logic. A cloud fallback must be explicit, policy-controlled and observable; sensitive account data must not be sent to a cloud model unless an approved data policy permits it.

## 4. AI and latency boundary

AI models are for research, interpretation, explanation, critique and asynchronous decision support. They are **not** in the time-critical market-data, signal-calculation, risk-check or order-submission path.

- Live or historical prices are processed by deterministic code and validated data pipelines.
- Indicators, signal calculations, position sizing and risk limits are computed by code.
- AI may review structured summaries and propose or challenge hypotheses.
- The Risk Wall and Engine must operate safely without an AI response.
- A slow, unavailable or malformed model response must never delay a safety check or cause an order to be sent.
- Self-hosted inference is not necessarily disconnected from the internet: the model can run under our control while approved market/news data is ingested separately.
- No LLM should be invoked for every price tick. Any future low-latency strategy requires a separately measured and justified architecture.

## 5. Market data requirements

Before selecting a provider, compare:
- Historical coverage and depth.
- Daily and intraday availability, if later needed.
- Corporate actions and adjusted/unadjusted prices.
- Point-in-time fundamentals and filings.
- Data corrections and timestamp semantics.
- Reliability and missing-data behaviour.
- API limits, cost and support.
- Licence terms and permitted automated use.

Do not assume free or unofficial endpoints are suitable for systematic research or commercial/automated use.

## 6. Broker and paper-trading requirements

HDFC SKY is the first broker candidate for integration. The integration must begin read-only and remain optional behind a broker adapter. See [HDFC SKY integration notes](../integrations/hdfc-sky.md). Evaluation criteria:
- Official API and current documentation.
- Availability of a genuine paper/sandbox environment.
- Order types and lifecycle visibility.
- Webhook/polling support and rate limits.
- Authentication, token expiry and MFA.
- API terms, automation restrictions and current regulatory requirements.
- Exportable order and trade history for reconciliation.

A simulated internal execution adapter may be used before broker paper trading, but it must be clearly labelled as a simulator and must not be presented as broker-confirmed paper execution.

## 7. Two operating desks

The platform will support two distinct operating desks:

### Investment Desk
- Read and analyse holdings, cash and portfolio history.
- Monitor allocation, concentration, sector exposure and drift.
- Produce research and proposed rebalancing actions.
- Require human approval for all portfolio changes.
- Focus on longer-term portfolio outcomes; any shorter-term tactical activity must be explicitly classified.

### Trading Desk
- Discover and test systematic swing and positional strategies.
- Maintain separate strategy capital, positions, P&L and risk limits.
- Report swing and positional performance separately.
- Progress through backtesting and paper trading before any live capability.
- Require its own approval and execution controls.

The desks may share market data, instrument reference data, research evidence and infrastructure. They must not silently share capital, positions, performance attribution or risk budgets. Portfolio-level aggregate exposure should still be visible to the Risk Wall where legally and technically permitted.

## 8. Research and strategy lifecycle

Every idea should move through explicit states:

`DRAFT → SOURCED → CHALLENGED → TESTABLE → BACKTESTED → PAPER_CANDIDATE → PAPER_ACTIVE → RETIRED`

A failed check moves an idea to a rejected or needs-research state with a reason. State changes must be recorded; an AI agent cannot promote its own idea.

## 9. Decisions requiring owner confirmation

1. Confirm NSE cash equities and ETFs as the initial universe.
2. Confirm end-of-day research as the first operating cadence.
3. The two-desk objective is confirmed: Investment Desk and Trading Desk, kept operationally and financially separate.
4. Swing and positional trading horizons are confirmed; strategy-level definitions and risk budgets remain to be specified.
5. Hybrid AI is confirmed: self-hosted/offline-capable inference with cloud AI as a controlled fallback.
6. Agree whether the first Lab should evaluate one transparent baseline strategy before exploring AI-generated strategies.

## 10. Recommended first implementation milestone

After the remaining scope is confirmed:

**M1.0 — Research Desk contract**
- Define versioned JSON schemas for ideas, evidence and judgements.
- Define source allowlist and evidence requirements.
- Define Chief/Scout/Judge input/output contracts.
- Define a model gateway contract supporting self-hosted and cloud providers.
- Create sample fixtures and schema validation tests.
- Implement a research-only workflow with no broker or order capability.

## 11. Guardrail

No broker credentials, live order endpoints, or live-trading code should be introduced during M0.2 or Phase 1.
