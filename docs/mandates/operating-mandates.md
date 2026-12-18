# VTR Trading Desk — Operating Mandates

**Status:** Owner-approved operating direction, risk limits, benchmarks, evidence gates and operational sector/valuation/freshness conventions recorded; provider permissions remain open.  
**Date:** 2026-12-18

## 1. Purpose and separation

VTR operates two distinct desks:

- **Investment Desk:** monitors and supports the user's existing long-term investment portfolio.
- **Trading Desk:** researches, tests and eventually paper-trades systematic swing and positional strategies.

They may share approved market data, instrument reference data and research infrastructure. They must not silently share capital, positions, mandates, risk budgets, performance attribution or execution permissions.

A consolidated portfolio view may show aggregate exposure across both desks, but it must preserve each desk's ledger and ownership.

## 2. Investment Desk mandate

### Objective

Provide disciplined, evidence-based portfolio monitoring and decision support, with an emphasis on long-term capital growth, portfolio quality, concentration awareness and informed rebalancing.

The desk is an analyst and decision-support system. It does not independently buy, sell, transfer funds or modify broker orders.

### Investment philosophy and known preferences

The initial configuration should reflect the owner's previously stated preferences:
- Medium risk tolerance and a mid-to-long-term investment horizon.
- Distinguish long-term core holdings from tactical/satellite positions.
- Interest in quality businesses at sensible valuations; a preference for examining companies below ₹500 is a research preference, not a hard eligibility rule or a claim that lower share price means cheaper valuation.
- Willingness to examine cyclical sectors.
- GTT orders may be considered as a mechanism for staged accumulation, subject to broker support and explicit owner approval.

These preferences are configurable and should be revisited periodically. They are not a substitute for company valuation, suitability or risk analysis.

### Responsibilities

1. **Portfolio visibility:** holdings, quantities, average cost, current value, cash/funds, realised and unrealised P&L, dividends and corporate actions where data is available.
2. **Allocation analysis:** asset/instrument, sector, industry and single-name concentration.
3. **Portfolio health:** drawdown, volatility, liquidity, overlap, concentration and drift from the owner's chosen allocation.
4. **Company research:** business model, financial quality, balance sheet, cash flows, governance, valuation and material risks.
5. **Opportunity monitoring:** watchlists, valuation ranges, events, earnings and staged accumulation candidates.
6. **Rebalancing analysis:** identify drift and produce reasoned proposals with tax/cost implications where data is available.
7. **Reporting:** concise periodic portfolio health reports and alerts for material events or policy breaches.

### Initial monitoring thresholds

The owner previously expressed portfolio rebalancing guardrails of:
- Single-name concentration: **10%**
- Sector concentration: **30%**

For the initial design these are **review/alert thresholds**, not automatic sell instructions or guaranteed hard limits. The owner explicitly confirmed retaining these thresholds on 2026-12-18. **Owner-approved concentration methodology (2026-12-18):**
- **Denominator:** total current market value of the Investment Desk's direct equity holdings plus ETF holdings.
- **Cash and fixed deposits:** excluded from this denominator; report them separately rather than allowing them to dilute equity concentration.
- **Single-stock exposure:** combine direct holdings with the relevant underlying stock exposure inside ETFs, where reliable look-through holdings and weights are available.
- **Sector exposure:** combine direct equity exposure with ETF underlying sector exposure, where reliable look-through data is available.
- **Incomplete look-through:** mark the affected exposure as unknown/unresolved; never silently treat missing ETF constituents or weights as zero.
- **Other asset classes:** do not silently include them in this denominator. Report separately until a methodology is explicitly approved.

Crossing a threshold triggers analysis and an owner-facing explanation; it does not trigger a trade. The implementation must document valuation timestamps, source data, treatment of stale/missing constituent weights, and avoid double-counting ETF market value and its underlying exposures.


### Sector taxonomy, valuation and data freshness (owner-approved 2026-12-18)

**Sector taxonomy**
- Use the official NSE Indices Industry Classification hierarchy: Macro-Economic Sector → Sector → Industry → Basic Industry.
- Use the second-level **Sector** field for the 30% sector concentration review/alert calculation; retain all four levels in the instrument/company reference data.
- Use the latest published NSE Indices classification and record its source/version and effective or publication date with each snapshot.
- Apply classification changes prospectively. Preserve prior dated classifications for historical analysis and backtests; do not rewrite historical sector attribution silently.
- If the official classification is missing or ambiguous, mark it unknown and exclude it from neither the exception report nor the denominator silently. Do not guess or manually split diversified businesses; follow the official NSE classification.
- Source: [NSE Indices — Industry Classification](https://www.niftyindices.com/resources/industry-classification).

**Portfolio valuation convention**
- Use the official NSE closing price as the primary end-of-day valuation price for NSE-listed equity and ETFs.
- Create the authoritative portfolio valuation snapshot after the market close for each trading session, using IST. Identify each snapshot by trading date, exact timestamp and source.
- Use the latest successfully reconciled broker/portfolio quantity. If holdings have not been reconciled, label the portfolio unreconciled and do not present its valuation as complete.
- Apply confirmed corporate-action quantity adjustments with an auditable record; retain the effective date and source of each adjustment.
- Keep cash and fixed deposits outside the equity-plus-ETF concentration denominator and report them separately.
- Keep authoritative end-of-day valuation distinct from indicative intraday monitoring based on fresh quotes. Never mix intraday prices and closing prices in one snapshot without explicit labelling.

**Data freshness and exception policy**
- Intraday equity/ETF quotes: during market hours, accept as current only when the quote timestamp is no more than 15 minutes old. Stale quotes must be visibly marked and must suppress actionable signals and new paper entries that depend on them.
- Official closing prices: require the current trading session's official close. If unavailable, mark the affected valuation unresolved; do not silently carry forward an old close as current.
- Broker holdings: require the latest successful reconciliation. Otherwise mark the portfolio unreconciled and its valuation incomplete.
- NSE classification: use the latest published classification version. If the source cannot be refreshed or version verified, flag the classification as outdated/unverified.
- ETF look-through: use the latest available constituent disclosure and record its as-of date. Missing, stale or incomplete holdings/weights make the affected stock/sector exposure unknown or partial, never zero.
- Missing data is never interpreted as zero. Missing critical prices or quantities make the affected valuation incomplete; missing look-through makes the relevant attributed exposure unresolved. Report exceptions explicitly.
- Every snapshot must record valuation date/time and timezone, market-data source, broker reconciliation timestamp, NSE classification version/effective date, ETF constituent as-of date where applicable, freshness status and exceptions.

### Core and tactical classification

Each holding should be explicitly classified as one of:
- **Core:** long-term holding with a documented thesis, intended role and review conditions.
- **Tactical/Satellite:** smaller, thesis-specific exposure with a defined reason for holding and exit/review conditions.
- **Unclassified:** awaiting owner review; the system must not infer classification from a ticker or holding duration.

**Classification workflow (owner decision, 2026-12-18):** The owner classifies holdings manually. The system may recommend a classification or flag a possible change, but must leave the holding unchanged until the owner approves it. Unclassified remains the default for holdings not yet reviewed.

**Review cadence (owner-approved 2026-12-18):**
- Conduct a full Core/Tactical classification review **quarterly**.
- Raise event-driven review flags when material developments occur, including earnings or business deterioration, governance concerns, significant corporate actions, or a material change to the investment thesis.
- AI may identify and explain review candidates, but classification changes remain manual and require explicit owner approval.

The desk should flag tactical positions that grow beyond their approved role and core holdings whose original thesis or risk profile materially changes.

### Decision rights

The Investment Desk may:
- Read and analyse authorised portfolio data.
- Generate watchlists, alerts, research and proposed actions.
- Simulate allocation and rebalancing scenarios.

The Investment Desk may not:
- Place, amend or cancel orders.
- Change holdings or move money.
- Reclassify a holding as core/tactical without owner approval.
- Change concentration limits or risk policy.
- Treat an AI-generated recommendation as an instruction.

All portfolio actions require explicit human approval and, when broker integration exists, a separately authorised execution workflow.

## 3. Trading Desk mandate

### Objective

Discover, test and monitor systematic strategies with measurable rules and a transparent record of performance, risk and operating behaviour.

The Trading Desk is not an extension of the Investment Desk and does not manage long-term core holdings.

### Initial NSE universe and liquidity filters

**Owner-approved initial filters (2026-12-18):**

- **Individual NSE-listed cash-equity stocks:** 20-trading-day average daily traded value of at least **₹2 crore**.
- **NSE-listed ETFs:** 20-trading-day average daily traded value of at least **₹50 lakh**, and AUM of at least **₹100 crore**.
- Exclude SME-platform listings, suspended securities and instruments currently under applicable exchange/broker trading restrictions.
- Re-evaluate eligibility using current exchange status and rolling market data; a security that no longer qualifies must be flagged and excluded from new strategy entries until reviewed.

These are initial research-universe eligibility filters, not guarantees of execution liquidity. The data pipeline must define the traded-value source, 20-session window, handling of holidays/zero-volume sessions, ETF AUM source/as-of date and stale-data behaviour. Strategy-specific liquidity and slippage constraints may be stricter. No instrument should be treated as eligible when required data is missing or stale.

### Strategy horizons

Maintain two separate strategy families:

**Swing**
- Owner-approved working holding period: **3–20 trading days** (2026-12-18).
- Candidate approaches may include trend continuation, breakouts, pullbacks and momentum.

**Positional**
- Owner-approved working holding period: **20–90 trading days** (2026-12-18).
- Candidate approaches may combine trend, sector/market regime and fundamental context.

These are the agreed initial working ranges; an individual strategy must still define its own expected holding period, maximum holding period, and exit/time-stop rules.

Each strategy must define entry, exit, stop/invalidation, time stop, liquidity requirements and costs.

### Responsibilities

1. Discover candidate ideas and hypotheses.
2. Require evidence and independently challenge each idea.
3. Convert approved hypotheses into explicit, testable rules.
4. Backtest with point-in-time data and realistic costs.
5. Evaluate out-of-sample and across market regimes.
6. Promote only eligible strategies to paper trading after owner-approved gates.
7. Monitor strategy drift, drawdowns, turnover, capacity and operational failures.
8. Retire or suspend strategies when predefined conditions are met.

### Initial paper-trading numerical limits (owner-approved 2026-12-18)

Apply these limits independently to each strategy family, using its ₹1,25,000 virtual allocation as the percentage denominator. Swing and Positional start with identical limits.

| Control | Limit | Initial rupee value per family |
|---|---:|---:|
| Maximum planned risk per trade | 0.5% | ₹625 |
| Maximum aggregate open stop risk | 2.0% | ₹2,500 |
| Maximum daily loss | 1.5% | ₹1,875 |
| Maximum weekly loss | 3.0% | ₹3,750 |
| Maximum peak-to-trough drawdown | 8.0% | ₹10,000 |
| Maximum single-position notional | 20% | ₹25,000 |
| Maximum concurrent positions | 5 | 5 positions |

Definitions and enforcement:
- **Risk per trade:** planned loss from entry to the initial protective stop, multiplied by quantity, plus estimated transaction costs and slippage. Size positions so this does not exceed ₹625. A missing or invalid protective stop means reject the entry.
- **Aggregate open stop risk:** sum of remaining risk to valid protective stops across open positions, plus estimated costs/slippage; must not exceed ₹2,500. Do not assume stops guarantee fills at their trigger prices.
- **Daily and weekly loss:** include realised and unrealised P&L, fees, taxes and simulated slippage. Loss limits are based on the strategy-family starting allocation and do not reset on process restart. On reaching either limit, block new entries for the applicable period and require review before reactivation.
- **Drawdown:** measured from the highest recorded strategy-family equity to current equity, including realised and unrealised P&L and costs. At 8%, pause new entries and require explicit owner review before resuming.
- **Position notional:** market value at entry may not exceed ₹25,000 per position. This is a cap, not a target.
- **Concurrent positions:** no more than five open positions per family. Pending entries count toward exposure/position checks to prevent over-allocation.
- **Fail-closed behaviour:** missing, stale or inconsistent price, quantity, stop, equity, P&L, cost or instrument-status data rejects new entries. Risk checks are deterministic; AI cannot override or relax them.
- **Gap/slippage caveat:** actual losses may exceed planned stop risk in a gap, halt or illiquid market. The simulator must model conservative slippage and gap scenarios and report breaches rather than hiding them.
- These are initial paper-only limits. Any modification requires explicit owner approval, versioned policy change and audit record. They do not authorise live trading.

### Benchmarks and strategy-evidence gates (owner-approved 2026-12-18)

**Benchmark policy**
- **Primary benchmark for Swing and Positional:** Nifty 500 TRI.
- **Secondary market-context benchmark:** Nifty MidSmallcap 400 TRI.
- **Large-cap reference:** Nifty 50 TRI.
- For an ETF-focused strategy, additionally compare against the ETF's own underlying index total-return version where a reliable, comparable series is available.
- Use total-return series where available so dividends are treated consistently. Record the exact index variant, data vendor/source, currency, observation calendar and data timestamp. Do not silently substitute a price index for a TRI series; disclose any proxy and its limitations.
- Benchmark comparisons must use aligned dates and the same cash-flow, fee and tax assumptions. These are evaluation references, not investable portfolio allocations.

**Gate 1 — Historical backtest**
- Prefer at least five years of suitable historical data, where available, and include materially different market regimes (bull, bear and sideways).
- Require at least 100 completed trades for an initial statistical review. If the strategy naturally produces fewer trades, classify the evidence as insufficient rather than relaxing the threshold silently.
- Include realistic brokerage, statutory charges, taxes where applicable, bid/ask spread, slippage and market impact assumptions.
- Address survivorship bias, look-ahead bias, corporate actions, delisted securities, point-in-time universe membership and data gaps.
- Record all assumptions, code/version identifiers and data provenance.

**Gate 2 — Out-of-sample validation**
- Reserve at least 30% of the eligible historical period as untouched out-of-sample data.
- Do not tune parameters, select features or make discretionary rule changes using the reserved period.
- Use walk-forward validation and report each test window, not only a blended headline.
- Report in-sample, out-of-sample and walk-forward results separately. A failed out-of-sample result blocks promotion to paper trading until a new hypothesis/version is independently tested.

**Gate 3 — Paper trading**
- Minimum observation period: six calendar months.
- Minimum sample: 20 completed paper trades. If 20 trades are not completed, extend observation up to 12 months; if the sample is still insufficient, retain the strategy as inconclusive.
- Preserve the strategy version and rules throughout the evaluation. A material rule/parameter change creates a new version and restarts the relevant validation clock.
- Record signals, intended and simulated fills, rejected orders, costs, slippage, missed trades, data outages and Risk Wall decisions.

**Gate 4 — Promotion review**
- Positive net performance after all modelled costs over the paper evaluation period.
- Better risk-adjusted performance than the primary benchmark over comparable periods, with sample size and uncertainty disclosed.
- Drawdown and all risk controls remain within approved limits; no unresolved risk-limit breach.
- No unresolved data-quality, operational, reconciliation, security or audit failures.
- Review performance across market regimes and out-of-sample windows; report uncertainty and avoid treating a small sample as proof.
- Promotion requires explicit owner approval. Passing these gates does not guarantee future profitability and does not authorise live trading.

**Mandatory strategy report**
- Net and benchmark-relative returns; maximum drawdown; volatility; Sharpe and Sortino ratios with calculation conventions; profit factor; win rate; average win/loss; trade count; average holding period; turnover; costs and slippage; exposure; and performance by market regime and validation window.
- Show benchmark series, strategy series, date range, data source, strategy/code version and assumptions.
- Report failed tests and operational incidents alongside successful results. Do not rank strategies on win rate alone.

### Strategy isolation

Every strategy must have:
- Unique strategy ID and version.
- Horizon classification (swing or positional).
- Written thesis and rule specification.
- Separate virtual capital allocation and risk budget.
- Instrument universe and liquidity criteria.
- Benchmark and evaluation period, using the approved benchmark policy and evidence gates.
- Entry, exit, sizing and stop/invalidation rules.
- Full cost model.
- Backtest and paper-trading records.
- Promotion, pause and retirement criteria.

Swing and positional results must be reported separately. Results must not be blended to hide poor performance in one category.

### Decision rights

During research and validation, the Trading Desk may generate ideas, run tests and produce paper signals. In Phase 3 it may submit orders only to an explicitly designated paper simulator/account after deterministic Risk Wall checks and the required approval model.

It may not:
- Access Investment Desk capital or alter Investment Desk holdings.
- Increase its own capital or risk limits.
- Override the Risk Wall.
- Use a backtest as proof of future profitability.
- Place live orders during Phases 0–3.
- Promote its own strategy to a higher lifecycle state without required review.

## 4. Shared controls and data

- A common instrument master and approved market-data layer may serve both desks.
- Portfolio ledgers, cash, positions, P&L, mandates and risk budgets remain separate.
- The system may calculate aggregate exposure across both desks for visibility and concentration warnings.
- AI agents have no broker credentials.
- All AI-generated outputs are untrusted until schema-validated and independently checked.
- Quantitative calculations, sizing, risk checks and order-state transitions are deterministic code.
- AI is asynchronous and is never called for every price tick.
- Missing, stale or inconsistent critical data causes a fail-closed result.

## 5. Lifecycle and authority

Investment Desk:
`IMPORTED → RECONCILED → CLASSIFIED → MONITORED → REVIEW_REQUIRED`

Trading strategy:
`IDEA → SOURCED → CHALLENGED → TESTABLE → BACKTESTED → PAPER_CANDIDATE → PAPER_ACTIVE → PAUSED/RETIRED`

Every transition must be timestamped and attributable. AI agents may propose transitions but cannot grant approval.

## 6. Initial rollout

- Phase 1: Investment Desk read-only portfolio snapshot design and Trading Desk research-only workflows.
- Phase 2: deterministic backtesting for swing and positional strategies.
- Phase 3: paper-only trading, separate virtual allocations and Risk Wall.
- Phase 4: live pilot only after a separate explicit decision, current broker/regulatory review, security review and all acceptance gates.

## 7. Operational decisions and remaining external gates

The approved liquidity calculation, data-source hierarchy, holiday handling, stale-data rules and restriction refresh policy are specified in [Market Data and Liquidity Policy](../research/market-data-and-liquidity-policy.md). The following owner-approved settings remain in force:
- Initial Trading Desk universe: **NSE-listed cash-equity shares and ETFs only** (owner-approved 2026-12-18); derivatives and BSE-only instruments are outside the initial scope.
- Concentration methodology approved: denominator is current market value of direct equity plus ETF holdings; exclude cash and FDs. Attribute ETF exposure to underlying stocks/sectors where reliable look-through data exists; mark missing look-through as unknown. Other asset classes remain separately reported pending an explicit rule.
- Core/tactical classification workflow and quarterly/event-driven review cadence approved; owner approval required for every reclassification.
- Sector taxonomy, end-of-day valuation and data freshness/exception conventions approved and recorded above.
- Initial working holding periods confirmed: swing 3–20 trading days; positional 20–90 trading days. Individual strategies must specify their own exit rules.
- Initial Trading Desk paper-trading virtual capital: **₹2,50,000 total starting allocation**, split equally between the two strategy families (owner-approved 2026-12-18): **₹1,25,000 Swing** and **₹1,25,000 Positional**. This is simulated capital only, not funded/live capital. The split is a starting allocation, not a performance-based weighting; any later change requires explicit owner approval and documented evidence. Initial paper risk limits are approved above.
- Benchmarks and evidence gates approved above.

**External activation gates (not design decisions):**
- Confirm that NSE public-report data may be automatically ingested and stored for the intended internal research/paper use, or procure a suitable licensed data feed. Until then, automated market-data ingestion is disabled; use only owner-provided/licensed fixtures with provenance.
- Confirm HDFC SKY Holdings API production availability and a genuinely read-only permission scope for this account. If not available, use manual owner-exported holdings files; do not enable an order-capable token merely for portfolio visibility.

Initial numerical paper-trading limits are approved as recorded above; these are simulation controls only and do not authorise live trading.
