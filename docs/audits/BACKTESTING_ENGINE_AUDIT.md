# Backtesting Engine Audit

Audited commit: `5213f42` (engine and its tests unchanged since PR #14, `0405944`). Date: 2026-12-21.

## 1. Executive summary

The core sequencing is sound: a close signal cannot fill on the same session, stops win ambiguous bars, stop gaps fill at the open, and cash cannot be overspent at entry. No same-bar look-ahead was found in the engine.

**The engine is not yet fit to produce strategy-promotion evidence.** The findings below are the audit baseline; the remediation sections record subsequent changes and current limitations.

- Sharpe and Sortino are not annualised (understated in magnitude about 15.9 times).
- CI path filters omit `src/**`, so a change to engine code alone does not trigger tests.
- Orders survive data gaps indefinitely, can be silently overwritten, and dead holdings keep their last price.
- The approved paper-trading risk limits are not applied, apart from a caller-chosen notional cap and a required stop.

Counts: 1 Critical, 6 High, 7 Medium, 4 Low.

Severity: **Critical** = a headline result is wrong on ordinary input; **High** = can materially mislead results or bypass an approved control; **Medium** = bias or distortion in narrower conditions; **Low** = minor or presentational.

## 2. Components reviewed

- `src/vtr_trading_desk/backtest.py`, `market_data.py`
- `tests/test_backtest.py`, `.github/workflows/contract-tests.yml`, `pyproject.toml`
- `README.md`, `docs/PROJECT_STATUS.md`, `docs/BACKLOG.md`, `docs/roadmap/roadmap.md`
- `docs/research/deterministic-backtesting.md`, `deterministic-market-data-core.md`
- `docs/governance/risk-and-safety.md`, `docs/mandates/operating-mandates.md` (searched for relevant clauses)

No `AGENTS.md` exists. Schemas, eligibility and strategy registry were not audited: the engine does not import them.

## 3. Findings

### Critical

**C-01 Sharpe and Sortino are not annualised.** The numerator is `mean * sqrt(252)` and the denominator is `stdev * sqrt(252)`, so the factors cancel and the daily ratio is reported. On the audit fixture: Sharpe 0.358 reported, 5.683 correct; Sortino 0.822 reported, 13.055 correct. (The fixture is short and synthetic; only the ratio matters.)
Fix: use `avg_return * 252` in both numerators. Discard any stored ratios.

### High

**H-01 CI does not watch source code.** Neither `push` nor `pull_request` paths include `src/**` or `pyproject.toml`. `push` also lists only `main` and `feature/**`.
Fix: add both paths to both triggers, or remove the path filters.

**H-02 Pending orders never expire.** An entry can fill weeks later at an unrelated price. A signal is also accepted on a date where that instrument has no bar, as long as any other instrument traded.
Fix: supply an exchange calendar; expire entries after the next exchange session; reject entry signals without a current bar; count expiries. Exits should persist and be flagged.

**H-03 A later signal overwrites a pending one.** `pending[instrument] = signal` lets a new entry replace an unfilled exit. The exit is lost and no counter records it.
Fix: give exits precedence and count every replaced or cancelled order.

**H-04 Stale marks are unbounded.** A delisted, suspended or truncated series keeps its last close for the rest of the run, so equity can be overstated and drawdown understated. Stops cannot trigger.
Fix: report mark age per position, set a maximum age, then fail the run or apply an explicit, owner-approved write-down. Block new entries meanwhile.

**H-05 No corporate-action handling.** An unadjusted 1:5 split is booked as a stop-loss with an 80% price fall. Dividends are ignored, and nothing records whether a series is adjusted.
Fix: require declared adjustment status, or apply actions to quantity, entry, stop and target.

**H-06 Approved risk limits were not enforced in the audit baseline.** Reproduced: planned risk of ₹12,500 against a ₹625 limit; six positions against a limit of five; a new entry after a drawdown above 8%. Aggregate open risk, daily and weekly loss blocks, and fixed notional enforcement were also absent. See Remediation R5 for current backtest coverage; paper-runtime integration and durable state persistence remain outstanding.

### Medium

**M-01 Entry below the stop.** The stop is compared with the slipped fill, not the open. With stop 100, open 99.9 and 1% slippage, the entry is accepted and immediately stopped out. Fix: also reject when `open <= stop`.

**M-02 Same-open results depend on list order.** Exit-then-entry funds the entry; entry-then-exit rejects it. Fix: define an order, for example exits first, then entries by explicit priority. Decide whether same-open sale proceeds are spendable.

**M-03 Liquidity is ignored.** Zero-volume bars fill. There is no participation cap, market impact or circuit-limit handling. Targets fill on a bare touch, which is optimistic.

**M-04 Cost model is too coarse.** One proportional fee rate applies to both sides, so side-specific taxes and flat charges (such as per-sell depository fees) cannot be expressed. All costs default to zero without warning. Fix: versioned buy and sell schedules with fixed components, taken from current official sources.

**M-05 Reported P&L can mislead.** `gross_realized_pnl` already includes slippage and spread, and `total_costs` excludes them. Open positions carry no exit cost, and unrealised P&L is not reported. Win rate and profit factor cover closed trades only, so held losers do not appear. No gross return is reported.

**M-06 `holding_sessions` depends on the other series supplied.** It counts the union of all dates, so adding an unrelated instrument changes the figure. Counting exchange sessions through a suspension may be right for time stops; the union of data dates is not an exchange calendar. Returns and volatility use the same union.

**M-07 Required metrics are missing.** Annualised return, regime breakdown, benchmark-relative return, exposure, unrealised P&L, expectancy and slippage cost. The mandatory strategy report needs most of these.

### Low

- **L-01** Turnover counts buys plus sells over the whole run and is not annualised.
- **L-02** Drawdown is close-to-close only, so intraday drawdown is not captured.
- **L-03** Input hardening: bps values have no upper bound; a generator passed as a day's signals is consumed by validation and then silently does nothing; money is `float`; no tick-size rounding.
- **L-04** Existing metric tests assert only ranges (for example `>= 0`), which is why C-01 passed.

## 4. Previously identified limitations

| Item | Verdict |
|---|---|
| Unbounded stale mark | Confirmed, unresolved. Defect (H-04). |
| Global-index `holding_sessions` | Confirmed. Ambiguous definition with a real input-dependence problem (M-06). |
| Missing annualised return and regime metrics | Confirmed, unresolved. Missing features (M-07). |

## 5. Data integrity and bias

- **Look-ahead:** signals are supplied by the caller, so the engine cannot prove they were computed causally. `observed_at` is not used to check availability.
- **Survivorship and universe:** the caller chooses the instruments. There is no point-in-time membership or delisting record.
- **Missing bars:** not detected, because there is no calendar.

## 6. Verification and testing

`tests/test_backtest_audit.py` uses synthetic fixtures and no network. Result of `pytest -q` on Python 3.12.3: **63 passed, 15 expected failures**. Each expected failure is `strict`, so a fix makes the run fail until its marker is removed.

Independently checked and correct: net return, close-to-close drawdown, annualised volatility, closed-trade cash reconciliation, next-session execution, target gap and touch fills.

Not covered by a dedicated reproduction: M-04, M-05 (two pinning tests only), M-07, L-01 to L-03. These come from reading the code. Still untested: property-based accounting invariants and long multi-instrument scenarios. The Node tests (`npm run test:pages`) were not run.

## 7. Recommended order of work

1. H-01, then C-01.
2. H-02, H-03, M-01, M-02 (order lifecycle).
3. Exchange calendar, then H-04 and M-06.
4. H-05, M-03, M-04.
5. H-06 through TD-014.
6. M-05 and M-07.

Until items 1 to 4 and H-06 are done, treat results as engineering checks rather than Gate 1 evidence. No engine code was changed in this audit.

## Baseline refresh

H-01 was resolved in the refreshed `preview` baseline: the Contract Tests workflow now watches `src/**` and `pyproject.toml` for both pushes and pull requests, and push runs include `codex/**`. Its regression assertion remains active without an expected-failure marker. The remaining audit findings are unchanged; the backtesting engine was not modified.

## Remediation R1

C-01 was resolved by annualising mean return by 252 while retaining annualised standard deviation and downside deviation denominators. M-01 was resolved by rejecting entries whose next-session open is at or below the proposed stop before slippage is applied. Independent regression assertions for both fixes pass. Other findings remain open; this is not production-readiness approval.

## Remediation R2

H-02 and H-03 are addressed with a required `session_calendar` keyword argument to `run_backtest`. The caller supplies an ordered, unique list of NSE exchange sessions; the engine does not infer exchange sessions from instrument bars or fetch a calendar. Dates outside the supplied calendar are rejected, including bar dates and signal dates. This is a deliberate fail-closed API change: callers must provide an exchange-session calendar covering the entire simulation.

Entries signalled after session D close are eligible only at the next supplied exchange session open. A signal on a session without that instrument's bar is rejected. If its next exchange session has no instrument bar, the entry expires and is counted separately. Exit orders remain pending through missing instrument bars, and are surfaced by instrument id if still pending at the end. An exit takes precedence over same-session entries and cannot be overwritten; duplicate exits are resolved by lexicographically smallest reason, with all extra signals counted as cancelled. `BacktestResult` now reports filled entry/exit, expired entry and cancelled signal counts, plus pending exit count and instrument ids. `unfilled_signal_count` includes orders still pending at the end.

The deterministic tests cover exchange holidays (omitted from the supplied calendar) separately from missing instrument bars (present in the calendar). R2 does not address stale mark valuation (H-04), corporate actions (H-05), approved portfolio risk enforcement (H-06), M-02 to M-07 or L-01 to L-04. The engine remains a research simulator and is not production-ready.

## Remediation R3

H-04 is resolved with a fail-closed stale-mark policy. `BacktestConfig.max_mark_age_sessions` is configurable, defaults to one exchange session, and must be a non-negative integer. A mark age is the difference between the current session's index in the required `session_calendar` and the index of the last session with a valid bar for that instrument; a fresh observation has age zero. Thus one missing exchange session is tolerated by default, while a second consecutive missing session breaches the limit. Dates omitted from the supplied calendar do not count.

Before any orders or equity are processed for a session, every open position is checked. If any mark age exceeds the configured maximum, the run raises `BacktestError` identifying the instrument, last valid price date, current age and configured maximum. No stale value is carried into that session's equity or any derived metric, and no entry is processed on the breach session. Equity curve points expose the mark age and last price date for every open position while the mark remains within policy. No write-down or zero-value assumption is used. Pending exit lifecycle remains unchanged.

H-05 corporate actions and H-06 approved risk enforcement remain unresolved. M-02 to M-05, M-07 and L-01 to L-04 also remain unresolved. The engine remains a research simulator and is not production-ready.

## Remediation R4

H-05 is addressed by a required per-instrument `CorporateActionSeries` declaration. Every input price series must explicitly be `RAW` or `ADJUSTED`, declare complete action-history status, and provide action records. Adjusted series must assert adjustment of all OHLC fields (`open`, `high`, `low`, `close`) and enumerate exactly which supported action types are already reflected. Raw series must declare no adjusted action types or OHLC fields. Missing/ambiguous status, incomplete event history, mismatched instruments, out-of-calendar events, duplicate action ids or same-day sequence numbers fail closed. The completeness declaration is an input attestation; the engine has no provider or independent exchange feed to verify it.

Typed events carry action id, instrument, effective exchange session, sequence, provenance, and either an exact `Fraction` share ratio (new shares per old share) or cash amount per entitled share in the instrument's quote currency. At the start of the effective session, actions run in ascending sequence before order fills; this defines same-day split/dividend entitlement. Splits and bonus issues multiply quantity by the ratio and divide entry price, stop, target and prior mark by it. Reverse splits use the same rule. If any holding or pending entry would produce fractional shares, the engine raises because cash-in-lieu is not modelled; no rounding or value discard occurs. Cash dividends are credited once to cash for existing position quantity before ex-date entries execute. Actions declared already present in adjusted OHLC are recorded as `already_in_adjusted_ohlc` and not applied to positions or cash; remaining explicit events are applied. This prevents applying the same action twice under the declared contract.

Pending entry quantity and price thresholds transform before their eligible fill. Pending exits carry no price/quantity terms and remain pending under the existing R2 lifecycle until a bar is available. Processing outcomes and action provenance are returned in `corporate_action_records`. Synthetic tests cover value preservation, split/bonus/reverse split, fractional reverse-split rejection, dividend entitlement, adjusted-series no-double-counting, contract validation, deterministic same-day sequence, and pending orders. H-06 and all other unrelated findings remain unresolved. No provider completeness, production readiness or real-market action fidelity is claimed.

## Remediation R5

H-06 backtest enforcement is implemented through the reusable `vtr_trading_desk.risk.RiskWall` component. Its approved limits are fixed in code and cannot be passed or overridden by callers. Swing and Positional each have a separate ₹1,25,000 risk-equity ledger. The backtest evaluates every eligible entry using the actual slipped fill, stop and modeled entry/stop-exit costs; accepted positions are then recorded in the family ledger. Aggregate stop risk includes remaining entry-to-stop loss, entry costs and estimated exit slippage/fees. Exits do not call the entry gate and continue to execute after a family halt.

Limit boundaries are deterministic: planned trade risk, aggregate open risk and position notional allow equality and reject values above the cap; five open positions are allowed and the sixth is rejected. Daily loss, weekly loss and drawdown halt at equality (`>=`). Daily anchors use the previous close and reset on each supplied NSE session date (treated as the exchange-local IST date); weekly anchors reset on the first supplied session whose ISO week changes (Monday-based ISO weeks). Daily and weekly halts latch through their period. Drawdown is measured from each family's highest observed equity and latches for the lifetime of that Risk Wall state; there is no reset API. The eventual runtime must restore a trusted snapshot before accepting entries after restart. A separate backtest run is a separate simulation. There is no AI or caller limit override.

Family equity is fixed family capital plus family-specific realised P&L, dividends and open-position unrealised P&L. Open valuation includes paid entry fees and estimated liquidation slippage, spread, brokerage and statutory fees/taxes. Actual entry slippage is represented by the proposed fill. Each `RiskDecision` exposes a stable reason code, computed risk/loss values and a pre-entry family snapshot. The result exposes a final versioned `RiskWallSnapshot`; `RiskWall.restore` checks the policy version and family/state shape. This is a deterministic restoration contract, not durable persistence: no production repository or paper execution runtime is connected. The backtest's existing simulated cash remains a shared execution ledger; family risk calculations do not aggregate family P&L or limits. Same-open cash ordering (M-02) therefore remains a separate finding.

Tests cover the approved limit boundaries, multi-entry caps, family isolation, gap losses and costs, latch behavior, corporate-action quantity/stop adjustments, missing inputs, state restore and existing R1–R4 cases. The three H-06 strict expected-failure markers were removed because those backtest assertions now pass. H-06 remains partially outstanding for paper-runtime integration, durable/owner-controlled state recovery and independent review. M-02 to M-05, M-07 and L-01 to L-04 remain unresolved. This remediation does not establish production readiness.


## Remediation R6 — deterministic same-open ordering and zero-volume guard

M-02 is resolved for the current daily-bar simulator: due exit orders are processed before due entries, with instrument identifiers providing deterministic ordering within each class. The policy explicitly permits proceeds from exits processed at the same session open to fund later entries in that session. The strict signal-order regression is now active and passes under this contract. The simulator still has one shared execution-cash ledger; separate Swing and Positional runtime ledgers remain a paper-runtime requirement and are not claimed here.

M-03 is only partially mitigated: entries on zero-volume bars are rejected and the strict zero-volume regression is now active. Participation-rate limits, market impact, circuit-limit handling and conservative target-touch assumptions remain unresolved. M-03 therefore remains open.


## Remediation R7 — configurable liquidity participation guard

The simulator now supports an optional `max_participation_rate`. When configured, an entry is rejected (never partially filled) if requested quantity exceeds that fraction of the session bar's reported volume. Zero-volume entries remain rejected unconditionally. The option is unset by default because an appropriate participation limit depends on strategy, instrument liquidity and data quality; no universal percentage is assumed. Regression tests cover exact-boundary acceptance, over-limit rejection and invalid configuration. This is a partial M-03 mitigation only: market impact, circuit-price bands and conservative target-touch execution remain unresolved.
