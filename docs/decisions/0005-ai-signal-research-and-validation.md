# ADR 0005: AI Signal Research and Validation Framework

- **Status:** Accepted; owner-approved scope
- **Date:** 2026-12-18
- **Decision owner:** Project owner

## Context

The project needs a disciplined way to use AI in trading research without treating fluent model output as a price forecast or allowing AI to control risk or execution. The owner reviewed the supplied "How to Use AI to Win at Trading" visual document and approved adopting its core research principles as M0.4.

## Decision

Establish **M0.4 — AI Signal Research and Validation Framework**, specified in [AI Signal Research and Validation](../research/ai-signal-research-and-validation.md).

Adopt these principles:
- AI performs narrow, verifiable reading, classification and scoring; it does not make unconstrained price predictions or issue executable instructions.
- Every score is fixed-scale, versioned and linked to source evidence, timestamps, model and prompt provenance.
- Candidate signals must beat suitable simple baselines after realistic costs; report incremental value, not only raw score or hit rate.
- Evaluate predictive quality, calibration, expectancy and uncertainty with time-series-aware methods and correlation-aware effective sample sizes.
- Use chronological walk-forward testing, untouched OOS data and purge/embargo gaps covering overlapping label/holding horizons.
- Test added features through ablation and negative controls; account for multiple testing and overfitting.
- Monitor edge persistence and calibration drift using strategy-specific thresholds frozen before paper evaluation.
- Deterministic code retains authority over market calculations, sizing, Risk Wall checks and paper order lifecycle. AI cannot alter limits, bypass controls or approve promotion.

## Constraints

- M0.3 capital allocations, numerical risk limits, benchmarks, evidence gates and no-live-trading boundary remain unchanged.
- Volatility-aware sizing may be researched only as deterministic code and remains subordinate to every approved Risk Wall limit.
- This ADR does not approve a broker connection, live orders, real-money pilot or any change to trading authority.
- M0.3 provider permissions, HDFC SKY read-only availability and liquidity implementation questions remain separate.

## Consequences

- M0.4 is a separate research/engineering milestone and GitHub issue.
- Signal schemas, validation reports and experiment records must be versioned and auditable.
- Strategies that fail to outperform an appropriate baseline after costs, or whose evidence is compromised by leakage, dependence or overfitting, do not advance.
- Strategy-specific edge-decay thresholds must be set before paper evaluation; they cannot be retrofitted after observing results.

## Revisit when

The first AI-derived signal family has completed the documented validation protocol and its measured incremental value, limitations and operational behaviour can be independently reviewed.
