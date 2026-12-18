# M0.2 — Trading Desk Requirements and Technology Decisions

**Status:** Core owner decisions and M0.3 policies recorded; external data permissions and broker entitlement verification remain open  
**Phase:** 0 — Foundation

This worksheet converts the initial reference architecture into explicit project decisions. Items marked **Proposed** are recommendations, not approved implementation requirements.

## 1. Initial scope

| Decision | Starting point | Status |
|---|---|---|
| Market | Indian listed markets | Proposed |
| Exchange | NSE only for initial universe | Owner-approved (2026-12-18) |
| Instruments | NSE-listed cash-equity shares and ETFs | Owner-approved (2026-12-18) |
| Derivatives | Excluded from initial scope | Proposed |
| Trading mode | Research → backtest → paper only | Agreed principle |
| Live execution | Out of scope until separate approval | Agreed principle |
| Trading horizons | Swing and positional, separately defined and measured | Agreed |
| Operating desks | Investment Desk + Trading Desk, separate mandates and risk policies | Agreed |
| AI approach | Hybrid: self-hosted/offline-capable models plus controlled cloud fallback | Agreed |
| Initial broker | HDFC Securities / HDFC SKY as first candidate integration | Agreed direction; API onboarding pending |

## 2. Operating cadence

Start with a daily research and end-of-day decision cycle, rather than a 24/7 intraday system. This reduces operational complexity and fits the initial GitHub-first research workflow.

Swing and positional strategies must have separate strategy definitions, holding-period expectations, exit rules, benchmarks, cost assumptions and risk budgets. Intraday/tick-level strategies require a separate data, latency, hosting and compliance assessment.

## 3. Technology direction

| Area | Initial preference | Decision criteria |
|---|---|---|
| Language | Python | Research ecosystem, testing and data analysis |
| Agent orchestration | Thin provider-agnostic interfaces | Avoid hard dependency on one model vendor |
| AI inference | Hybrid model gateway: self-hosted open-weight model where practical; cloud model as controlled fallback | Quality, latency, privacy, cost and reliability |
| Data processing | Pandas initially | Simplicity and reproducibility |
| Statistical/ML models | Conventional Python ML/statistical libraries where justified | Measurable predictive value |
| Testing | pytest | Deterministic automated tests |
| CI | GitHub Actions | Runs on push and pull request |
| Development | GitHub web editor / Codespaces when needed | No local environment prerequisite |
| Persistence | Decide after Phase 1 data model is known | Durability, backup, audit and cost |
| Hosting | Defer until persistent inference or execution is required | Avoid premature infrastructure |
| Reporting | Markdown and machine-readable JSON/CSV artefacts | Easy inspection and reproducibility |

The model gateway must allow providers and models to be replaced without changing agent business logic. Cloud fallback must be explicit and policy-controlled. Sensitive account data must not be sent to a cloud model unless an approved data policy permits it.

## 4. AI and latency boundary

AI models support research, interpretation, explanation, critique and asynchronous decision support. They are not in the time-critical market-data, signal-calculation, risk-check or order-submission path.

- Prices are processed by deterministic, validated data pipelines.
- Indicators, signals, position sizing and risk limits are computed by code.
- AI may review structured summaries and propose or challenge hypotheses.
- Risk and execution services must remain safe without an AI response.
- No LLM should be invoked for every price tick.

## 5. Market data requirements

Before selecting a provider, compare historical coverage, corporate actions, point-in-time fundamentals, timestamp semantics, reliability, API limits, cost, licensing and permitted automated use. Do not assume free or unofficial endpoints are suitable for systematic research or automated use.

## 6. Broker and paper-trading requirements

HDFC SKY is the first broker candidate. Integration begins read-only behind a broker adapter, subject to actual account permissions and API availability. See [HDFC SKY integration notes](../integrations/hdfc-sky.md).

Evaluate official API availability, sandbox support, order lifecycle, rate limits, authentication, API terms, regulatory requirements and exportable history. An internal simulator must be labelled as simulation, not broker-confirmed paper execution.

## 7. Operating mandates

The owner has approved the two-desk model and the following M0.3 settings. The detailed policy is in [Operating Mandates](../mandates/operating-mandates.md).

- **Investment Desk:** read-only portfolio monitoring, company research, allocation/concentration analysis, watchlists and proposed rebalancing. No portfolio action without explicit human approval. Core and tactical/satellite holdings are classified separately.
- **Trading Desk:** systematic swing and positional strategy discovery, testing and paper trading. Each strategy has its own ID, virtual capital allocation, risk budget, benchmark, cost model and performance record.
- The desks may share approved market/reference data but keep separate ledgers, capital, positions, P&L and risk budgets.
- Aggregate exposure may be displayed for oversight without merging desk accounting.
- Investment Desk concentration thresholds: retain 10% single-name and 30% sector as review/alert thresholds, not automatic sell rules. Calculation conventions remain to be defined.
- Core/Tactical/Unclassified classification is manual by the owner; AI may recommend but cannot change classifications without approval. Review classifications quarterly, with event-driven review flags for material earnings/business deterioration, governance concerns, significant corporate actions or thesis changes.
- Initial Trading Desk paper capital: ₹2,50,000 simulated starting capital; this is not live/funded capital. Per-strategy allocations and numerical risk limits remain open.
- Initial universe: NSE-listed cash-equity shares and ETFs only; derivatives and BSE-only instruments excluded initially.
- Initial liquidity filters: stocks require 20-trading-day average daily traded value ≥ ₹2 crore; ETFs require 20-trading-day average daily traded value ≥ ₹50 lakh and AUM ≥ ₹100 crore. Exclude SME listings, suspended securities and instruments under applicable trading restrictions. These are eligibility screens, not execution guarantees.
- Working holding periods: swing 3–20 trading days; positional 20–90 trading days. Strategy-specific exits and time stops remain mandatory.
- No numerical Trading Desk risk budget is approved yet.

## 8. Research and strategy lifecycle

`IDEA → SOURCED → CHALLENGED → TESTABLE → BACKTESTED → PAPER_CANDIDATE → PAPER_ACTIVE → PAUSED/RETIRED`

Every state change must be timestamped and attributable. An AI agent cannot approve its own promotion.

## 9. M0.3 operational decisions and external gates

Owner-approved operational calculation conventions are documented in [Market Data and Liquidity Policy](../research/market-data-and-liquidity-policy.md) and [Operating Mandates](../mandates/operating-mandates.md). This includes the 20-completed-session traded-value calculation, holiday/missing-file behaviour, ETF AUM source and freshness, restriction-status refresh and fail-closed eligibility outcomes.

Remaining external gates are not policy choices and cannot be assumed:
1. Confirm NSE public-report automated ingestion/storage rights for internal research and paper use, or select a licensed provider with appropriate rights.
2. Confirm HDFC SKY Holdings API is production-enabled for this account and can be isolated to read-only permissions. If not, use manual owner-exported portfolio files.
3. Confirm source-provider coverage, correction handling and operational access before enabling automated ingestion.

Other M0.3 owner decisions are approved: end-of-day cadence; concentration methodology and sector taxonomy; quarterly/event-driven classification review; swing/positional horizons; ₹2,50,000 50:50 paper allocation; numerical risk limits; benchmarks and evidence gates. See Operating Mandates and Risk and Safety.

## 10. Next implementation milestone

**M1.0 — Research Desk contracts**
- Define versioned schemas for portfolio snapshots, holdings, research ideas, evidence and judgements.
- Define source allowlist and evidence requirements, including data licensing and provenance checks.
- Define Chief/Scout/Judge input/output contracts.
- Define a model gateway contract for self-hosted and cloud providers.
- Create fixtures and schema-validation tests.
- Implement read-only portfolio/research workflows with no broker order capability.

## 11. Guardrail

No broker credentials, live order endpoints or live-trading code should be introduced during M0.2 or Phase 1.
