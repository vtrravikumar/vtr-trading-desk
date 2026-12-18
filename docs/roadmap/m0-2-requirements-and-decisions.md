# M0.2 — Trading Desk Requirements and Technology Decisions

**Status:** Draft for owner review  
**Phase:** 0 — Foundation

This worksheet converts the initial reference architecture into explicit project decisions. Items marked **Proposed** are recommendations, not approved implementation requirements.

## 1. Initial scope

| Decision | Proposed starting point | Status |
|---|---|---|
| Market | Indian listed markets | Proposed |
| Exchange | NSE first; BSE only where required | Proposed |
| Instruments | Liquid cash-equity shares and ETFs | Proposed |
| Derivatives | Excluded from initial scope | Proposed |
| Trading mode | Research → backtest → paper only | Agreed principle |
| Live execution | Out of scope until separate approval | Agreed principle |
| Trading horizon | To be selected; avoid intraday complexity initially | Open |
| Strategy family | To be selected after research/data review | Open |
| Operating desks | Investment Desk + Trading Desk, with separate mandates and risk policies | **Agreed — Option 3** |
| Initial broker | HDFC Securities / HDFC SKY as the first candidate integration | **Agreed direction; API onboarding pending** |

## 2. Candidate operating model

Start with a **daily research and end-of-day decision cycle**, rather than a 24/7 intraday system.

Reasons:
- Lower operational and data-quality complexity.
- More compatible with GitHub-hosted scheduled workflows in early research phases.
- Easier to inspect, reproduce and review.
- Avoids premature dependence on streaming data and always-on infrastructure.

This is a proposed starting model and must be confirmed before strategy implementation.

## 3. Proposed technology direction

| Area | Initial preference | Decision criteria |
|---|---|---|
| Language | Python | Research ecosystem, testing and data analysis |
| Agent orchestration | Thin provider-agnostic Python interfaces | Avoid hard dependency on one model vendor |
| AI models | Select after a small provider evaluation | Structured output, tool control, cost and reliability |
| Data processing | Pandas initially; evaluate alternatives only if needed | Simplicity and reproducibility |
| Testing | pytest | Deterministic automated tests |
| CI | GitHub Actions | Runs on push and pull request |
| Development | GitHub web editor / Codespaces when needed | No local environment prerequisite |
| Persistence | Decide after Phase 1 data model is known | Durability, backup, audit and cost |
| Hosting | Defer until persistent execution is required | Avoid premature infrastructure |
| Reporting | Markdown and machine-readable JSON/CSV artefacts | Easy inspection and reproducibility |

No framework or cloud vendor is selected by this worksheet.

## 4. Market data requirements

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

## 5. Broker and paper-trading requirements

HDFC SKY is the first broker candidate for integration. The integration must begin read-only and remain optional behind a broker adapter. See [HDFC SKY integration notes](../integrations/hdfc-sky.md). Evaluation criteria:
- Official API and current documentation.
- Availability of a genuine paper/sandbox environment.
- Order types and lifecycle visibility.
- Webhook/polling support and rate limits.
- Authentication, token expiry and MFA.
- API terms, automation restrictions and current regulatory requirements.
- Exportable order and trade history for reconciliation.

A simulated internal execution adapter may be used before broker paper trading, but it must be clearly labelled as a simulator and must not be presented as broker-confirmed paper execution.

## 6. Two operating desks

The platform will support two distinct operating desks:

### Investment Desk
- Read and analyse holdings, cash and portfolio history.
- Monitor allocation, concentration, sector exposure and drift.
- Produce research and proposed rebalancing actions.
- Require human approval for all portfolio changes.

### Trading Desk
- Discover and test systematic strategies.
- Maintain separate strategy capital, positions, P&L and risk limits.
- Progress through backtesting and paper trading before any live capability.
- Require its own approval and execution controls.

The desks may share market data, instrument reference data, research evidence and infrastructure. They must not silently share capital, positions, performance attribution or risk budgets. Portfolio-level aggregate exposure should still be visible to the Risk Wall where legally and technically permitted.

## 7. Research and strategy lifecycle

Every idea should move through explicit states:

`DRAFT → SOURCED → CHALLENGED → TESTABLE → BACKTESTED → PAPER_CANDIDATE → PAPER_ACTIVE → RETIRED`

A failed check moves an idea to a rejected or needs-research state with a reason. State changes must be recorded; an AI agent cannot promote its own idea.

## 8. Decisions requiring owner confirmation

1. Confirm NSE cash equities and ETFs as the initial universe.
2. Choose a starting holding horizon (e.g. multi-day swing or longer-term positional).
3. Confirm end-of-day research as the first operating cadence.
4. The two-desk objective is confirmed: Investment Desk and Trading Desk, kept operationally and financially separate.
5. Agree whether the first Lab should evaluate one transparent baseline strategy before exploring AI-generated strategies.

## 9. Recommended first implementation milestone

After the above scope is confirmed:

**M1.0 — Research Desk contract**
- Define versioned JSON schemas for ideas, evidence and judgements.
- Define source allowlist and evidence requirements.
- Define Chief/Scout/Judge input/output contracts.
- Create sample fixtures and schema validation tests.
- Implement a research-only workflow with no broker or order capability.

## 10. Guardrail

No broker credentials, live order endpoints, or live-trading code should be introduced during M0.2 or Phase 1.
