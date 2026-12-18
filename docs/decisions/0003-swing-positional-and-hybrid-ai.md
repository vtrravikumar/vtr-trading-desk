# ADR 0003: Swing and Positional Horizons with Hybrid AI

- **Status:** Accepted
- **Date:** 2026-12-18
- **Decision owner:** Project owner

## Context

VTR Trading Desk is intended to support both investment portfolio decision support and systematic trading research. It should accommodate swing and positional strategies while avoiding premature dependence on tick-level automation. The owner also prefers a hybrid AI approach rather than exclusive dependence on cloud inference or a fully offline-only system.

## Decisions

### Trading horizons
- Support both swing and positional strategies.
- Treat them as separately configured and separately measured strategy classes.
- Define holding-period boundaries, entry/exit rules, benchmarks, costs and risk budgets per strategy before implementation.
- Begin with daily/end-of-day research and evaluation.
- Intraday and tick-level trading are outside the initial scope and require a separate architecture and compliance review.

### Hybrid AI
- Use a provider-neutral Model Gateway.
- Prefer self-hosted/open-weight inference for routine research and structured extraction when measured quality, latency, privacy and cost are suitable.
- Permit approved cloud AI providers as a controlled fallback for tasks where self-hosted inference is inadequate or unavailable.
- Record model/provider, model and prompt versions, routing reason, latency, usage/cost, validation status and output references.
- Apply data-classification rules before sending any information to a cloud model.

### Deterministic trading path
- No LLM is called for every price tick.
- Market-data ingestion, indicators, signals, position sizing, Risk Wall checks and order-state transitions are deterministic software.
- AI works asynchronously on research, interpretation, critique and periodic strategy reports.
- Quant, risk and execution services must remain safe when all AI providers are unavailable.

## Consequences

- A Model Gateway and evaluation harness are required.
- Swing and positional strategies need separate identifiers, benchmarks and reporting.
- Self-hosted inference capacity will be measured before any always-on GPU commitment.
- Cloud fallback introduces data-governance and cost controls.
- No live trading or broker order capability is authorised by this ADR.

## Revisit when

Representative Phase 1 workloads and model evaluations are available, or when a proposed intraday strategy requires materially different latency and infrastructure.
