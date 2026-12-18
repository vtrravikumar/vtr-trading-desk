# M0.4 — AI Signal Research and Validation Framework

**Status:** Owner-approved scope; engineering specification.  
**Approved:** 2026-12-18  
**Authority:** Research and paper-trading only. No live-trading authority.

## 1. Objective and governing principle

Use AI for narrow, verifiable information extraction and scoring, then test whether those features add predictive or economic value beyond simple baselines.

> AI reads, classifies, scores and explains. Deterministic code computes market features, validates evidence, tests signals, sizes positions and enforces risk. Humans approve strategy promotion.

Do not ask a language model to predict the next price or issue unconstrained buy/sell instructions. AI output is a research feature, not an order.

## 2. Scope and boundaries

In scope: AI-assisted extraction/scoring of news, filings, earnings commentary and corporate announcements; structured signal schemas and provenance; baselines, statistical validation, feature ablation, confidence calibration, dependence-aware evaluation; edge-decay monitoring.

Out of scope: AI-controlled orders, risk-limit changes or strategy promotion; language models in the time-critical price/sizing/Risk Wall/order path; live trading.

All M0.3 capital allocations, risk limits, benchmarks, evidence gates and no-live-trading boundaries remain unchanged. M0.3 provider permissions, HDFC SKY read-only availability and liquidity implementation questions remain separate.

## 3. Signal contract and evidence provenance

Every AI-derived feature must use a versioned machine-readable contract recording:
- Instrument identifier and exchange.
- Source/document identifier, URL or immutable reference, publisher and source content hash.
- Publication/event time, ingestion time and decision time separately, with timezone.
- Exact supporting quotation/span, source reference and evidence-validation result.
- Task/schema version, prompt version, model/provider/version and inference timestamp.
- Fixed-scale feature values, rationale, missing/uncertain fields and validation status.
- Whether the source was publicly available at the simulated decision time.

A score without traceable source evidence is invalid. Verify quotations against source text deterministically; unsupported or invented quotations invalidate the score. Missing information is unknown, not neutral or zero.

Initial candidate dimensions: relevance, novelty, event severity/materiality and polarity/context. Define fixed scales and scoring instructions for each. Do not combine dimensions into a composite until the formula/weights are specified, versioned and tested. Model self-reported confidence is not a calibrated probability.

## 4. Scoring and model governance

- Keep one fixed scale, schema, prompt and model version per experiment.
- A change to prompt, scale, schema, model, feature definition or preprocessing creates a new version and requires revalidation.
- Reject malformed, out-of-range, unsupported or incomplete outputs.
- Store raw and normalized output for audit, subject to data licensing/retention rules.
- Repeated calls to the same model/data are not independent opinions. Multi-agent consensus must not inflate effective sample size.
- Use independent sources/models for second opinions and disclose dependence.
- AI cannot override deterministic data checks, strategy rules or the Risk Wall.

## 5. Baselines and incremental value

Compare each candidate on the same dates, instruments, universe and cost assumptions against:
1. A simple deterministic rule.
2. Buy-and-hold or the relevant passive benchmark (Nifty 500 TRI remains the M0.3 primary benchmark).
3. A suitable random/coin-flip or shuffled-label diagnostic, preserving time structure and avoiding leakage.

Report incremental value over the strongest relevant baseline, not only raw hit rate or headline Sharpe. A result that does not beat an appropriate baseline after costs does not justify added complexity.

## 6. Statistical evaluation

Where relevant report:
- Rank and/or Pearson correlation between score and subsequent returns (Information Coefficient), including horizon, universe, dates and methodology.
- Calibration by score/confidence bucket: stated likelihood/band versus observed outcome frequency.
- Net expectancy, win/loss size, break-even hit rate and performance after realistic costs.
- Sample count, effective independent sample size, uncertainty/confidence intervals and regime breakdown.
- Turnover, capacity/liquidity constraints and sensitivity to spread, slippage, fees and taxes.

IC is a diagnostic, not proof of profitability. Correlated securities, overlapping holding periods, repeated events and repeated model calls reduce effective sample size. Report dependence and use suitable clustering, block-bootstrap or other time-series-aware methods rather than treating every row as independent.

Do not interpret model confidence labels as probabilities. Calibrate on held-out data and abstain when calibration/sample size is inadequate.

## 7. Leakage-safe validation

- Use chronological splits only; never randomly shuffle time-series rows for primary validation.
- Preserve the untouched out-of-sample reserve required by M0.3 (at least 30%).
- Use walk-forward evaluation: train on past data, purge/embargo overlapping information, then evaluate the next future block.
- Set purge/embargo length to cover the maximum relevant label/holding horizon and overlapping feature/target windows. Document it per experiment; never use a gap shorter than the information overlap.
- Use only information publicly available at the simulated decision time. Preserve publication, event, ingestion and decision timestamps.
- Prevent survivorship, look-ahead, corporate-action and point-in-time universe leakage.
- Where practical, hide instrument names/tickers and dates in diagnostics to test identity/event memorisation. If results collapse when identifiers are hidden, investigate possible leakage/memorisation; do not promote.

## 8. Feature and complexity controls

- Every added feature needs a written hypothesis.
- Use feature ablation and incremental tests to show improvement on untouched OOS data after costs.
- Track feature count, parameter trials, prompt/model variants and experiments; account for multiple testing and selection bias.
- Include negative controls, including random/noise features and shuffled labels where appropriate.
- Reject complexity that improves only in-sample or adds no robust value over the strongest baseline.
- Do not repeatedly tune against the reserved OOS set. Once used for diagnosis/selection, it is no longer untouched.

## 9. Edge persistence and degradation

Monitor rolling, version-aware net expectancy, benchmark-relative performance, IC where relevant, calibration drift, score-bucket outcomes, hit rate together with average win/loss and costs, turnover/slippage/liquidity, regime dependence, source delays, data coverage and model/schema changes.

Before paper activation, each strategy must define and freeze its own observation windows, minimum sample, degradation thresholds, alert levels, suspension rules and reactivation evidence. Do not invent universal numeric thresholds after observing results. Breaches trigger the predeclared pause/review workflow; AI cannot relax or reset controls.

## 10. Risk, sizing and lifecycle

Volatility-aware sizing may be researched as deterministic code only. It remains subordinate to every M0.3 Risk Wall limit, including planned risk/trade, aggregate open stop risk, position notional, concurrent positions, daily/weekly loss and drawdown.

Lifecycle: research hypothesis → frozen score/feature contract → baseline/negative controls → historical and walk-forward validation → untouched OOS → paper evaluation under M0.3 gates → owner review.

No stage authorises live trading. Existing M0.3 promotion requirements and explicit owner approval remain in force.

## 11. Mandatory experiment record

Preserve hypothesis/use/horizon; point-in-time universe; data sources, permissions, timestamps, as-of dates and hashes; feature definitions/scales/schema/prompt/model; code/config/dependency versions; train/validation/test boundaries and purge/embargo logic; baselines/negative controls/ablation/trial counts; gross/net results, costs, slippage, uncertainty, effective sample size and regime breakdown; failed tests, incidents, limitations and owner decision.

## 12. Acceptance criteria

M0.4 is complete when:
- Versioned AI signal schema and provenance requirements are documented and testable.
- Source quotation/evidence validation and invalid-output rejection are specified.
- Baselines and negative controls are part of the experiment protocol.
- Chronological walk-forward, untouched OOS and horizon-aware purge/embargo are implemented and tested.
- Feature ablation, confidence calibration and dependence-aware sample reporting are available where relevant.
- Strategy-specific edge-decay thresholds and suspension rules are frozen before paper evaluation.
- Reports disclose costs, uncertainty, sample dependence, regime behaviour and incremental baseline comparison.
- Existing M0.3 Risk Wall limits and no-live-trading boundary remain intact.

## 13. Related project policy

- [Operating Mandates](../mandates/operating-mandates.md)
- [Risk and Safety](../governance/risk-and-safety.md)
- [ADR 0004](../decisions/0004-separate-operating-mandates.md)
