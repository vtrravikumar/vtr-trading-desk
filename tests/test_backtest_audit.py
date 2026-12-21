"""Audit of the backtesting engine. Synthetic, deterministic fixtures only.

Strict xfail = confirmed defect or missing control; the assertion states the
desired behaviour, so a fix turns it into XPASS and fails the run until the
marker is removed. Unmarked tests verify or pin current behaviour.
"""
from datetime import date, datetime, timedelta, timezone
from math import sqrt
from pathlib import Path
from statistics import mean, stdev

import pytest

from vtr_trading_desk.backtest import (
    BacktestConfig, CostModel, EntrySignal, ExitSignal, run_backtest,
)
from vtr_trading_desk.market_data import DailyBar

A, B = "NSE:AAA", "NSE:BBB"


def d(n):
    return date(2026, 1, 1) + timedelta(days=n - 1)


def bar(n, o, h=None, l=None, c=None, *, name=A, volume=10_000):
    c = o if c is None else c
    h = max(o, c) if h is None else h
    l = min(o, c) if l is None else l
    return DailyBar(name, d(n), o, h, l, c, volume, "synthetic",
                    datetime(2026, 1, 1, 16, tzinfo=timezone.utc) + timedelta(days=n - 1))


def buy(name=A, qty=10, stop=50, target=None):
    return EntrySignal(name, qty, stop, target)


def run(bars, signals, cash=10_000, cap=None, **costs):
    return run_backtest(bars, signals, BacktestConfig(cash, cap or cash, CostModel(**costs)))


def defect(finding):
    return pytest.mark.xfail(strict=True, reason=finding)


def wavy():
    closes = [100, 100, 104, 101, 107, 103, 110]
    return run({A: [bar(i, 100, c=c) for i, c in enumerate(closes, 1)]}, {d(1): [buy()]})


def returns(result):
    eq = [p.equity for p in result.equity_curve]
    return [b / a - 1 for a, b in zip(eq, eq[1:])]


@defect("C-01 Sharpe is not annualised")
def test_sharpe_is_annualised():
    result = wavy()
    r = returns(result)
    assert result.sharpe_ratio == pytest.approx(mean(r) / stdev(r) * sqrt(252))


@defect("C-01 Sortino is not annualised")
def test_sortino_is_annualised():
    result = wavy()
    r = returns(result)
    downside = sqrt(mean(min(x, 0) ** 2 for x in r))
    assert result.sortino_ratio == pytest.approx(mean(r) / downside * sqrt(252))


def test_volatility_drawdown_and_net_return_match_independent_calculation():
    result = wavy()
    assert result.annualized_volatility_pct == pytest.approx(stdev(returns(result)) * sqrt(252) * 100)
    peak, worst = 10_000, 0
    for p in result.equity_curve:
        peak = max(peak, p.equity)
        worst = max(worst, 1 - p.equity / peak)
    assert result.max_drawdown_pct == pytest.approx(worst * 100)
    assert result.net_return_pct == pytest.approx((result.final_equity / 10_000 - 1) * 100)


def test_closed_trade_accounting_reconciles():
    result = run({A: [bar(1, 100), bar(2, 100), bar(3, 90), bar(4, 90)]},
                 {d(1): [buy()], d(2): [ExitSignal(A)]},
                 brokerage_bps=10, slippage_bps=10)
    assert result.final_equity == pytest.approx(10_000 + result.net_realized_pnl)
    t = result.trades[0]
    assert result.total_costs == pytest.approx(t.entry_cost + t.exit_cost)


def test_open_position_mark_excludes_exit_costs():
    result = run({A: [bar(1, 100), bar(2, 100)]}, {d(1): [buy()]}, brokerage_bps=100)
    assert result.final_equity == pytest.approx(9_990)  # liquidation would be 9,980
    assert result.net_realized_pnl == 0


def test_gross_pnl_is_already_net_of_slippage():
    result = run({A: [bar(1, 100), bar(2, 100), bar(3, 100)]},
                 {d(1): [buy()], d(2): [ExitSignal(A)]}, slippage_bps=100)
    assert result.gross_realized_pnl == pytest.approx(-20)
    assert result.total_costs == 0


@defect("H-02 pending order survives a data gap with no expiry")
def test_order_expires_when_instrument_misses_sessions():
    bars = {A: [bar(1, 100), bar(30, 200)], B: [bar(i, 10, name=B) for i in range(1, 31)]}
    assert run(bars, {d(1): [buy()]}).open_position_count == 0


@defect("H-02 signal accepted for a session with no bar for that instrument")
def test_no_fill_from_signal_dated_without_instrument_bar():
    bars = {A: [bar(3, 100)], B: [bar(i, 10, name=B) for i in range(1, 4)]}
    try:
        result = run(bars, {d(1): [buy()]})
    except ValueError:
        return
    assert result.open_position_count == 0


@defect("H-03 a later signal silently overwrites a pending exit")
def test_pending_exit_is_not_replaced_by_entry():
    bars = {A: [bar(1, 100), bar(2, 100), bar(5, 80)],
            B: [bar(i, 10, name=B) for i in range(1, 6)]}
    result = run(bars, {d(1): [buy()], d(2): [ExitSignal(A)], d(3): [buy()]})
    assert len(result.trades) == 1


@defect("H-04 no bound on stale marks; delisted or halted holding keeps full value")
def test_stale_position_is_surfaced():
    bars = {A: [bar(1, 100), bar(2, 100)], B: [bar(i, 10, name=B) for i in range(1, 61)]}
    result = run(bars, {d(1): [buy()]})
    assert result.equity_curve[-1].market_value < 1_000 or hasattr(result, "stale_mark_count")


@defect("H-05 an unadjusted 1:5 split is booked as a stop-loss")
def test_split_does_not_create_a_loss():
    bars = {A: [bar(1, 500), bar(2, 500), bar(3, 100)]}
    result = run(bars, {d(1): [buy(stop=450)]})
    assert result.final_equity == pytest.approx(10_000)


@defect("H-06 0.5% risk-per-trade limit not enforced")
def test_risk_per_trade_limit():
    result = run({A: [bar(1, 1000), bar(2, 1000)]}, {d(1): [buy(qty=25, stop=500)]},
                 cash=125_000, cap=25_000)  # planned risk 12,500 against a 625 limit
    assert result.open_position_count == 0


@defect("H-06 five-position limit not enforced")
def test_max_five_positions():
    names = [f"NSE:{i}" for i in range(6)]
    bars = {n: [bar(1, 100, name=n), bar(2, 100, name=n)] for n in names}
    result = run(bars, {d(1): [buy(n, qty=1, stop=99) for n in names]},
                 cash=125_000, cap=25_000)
    assert result.open_position_count <= 5


@defect("H-06 entries continue after the 8% drawdown halt")
def test_drawdown_halt():
    bars = {A: [bar(1, 100), bar(2, 100), bar(3, 80), bar(4, 80), bar(5, 80)]}
    result = run(bars, {d(1): [buy(qty=100, stop=90)], d(3): [buy(qty=1)]})
    assert result.open_position_count == 0


@defect("M-01 entry accepted although the open is already through the stop")
def test_reject_entry_when_open_is_below_stop():
    result = run({A: [bar(1, 101), bar(2, 99.9)]}, {d(1): [buy(stop=100)]}, slippage_bps=100)
    assert result.trades == ()


@defect("M-02 same-open fills depend on signal list order")
def test_signal_order_does_not_change_result():
    bars = {n: [bar(i, 100, name=n) for i in range(1, 4)] for n in (A, B)}
    def go(second):
        return run(bars, {d(1): [buy(A, qty=90)], d(2): second})
    exit_a, buy_b = ExitSignal(A), buy(B, qty=90)
    assert go([exit_a, buy_b]).open_position_count == go([buy_b, exit_a]).open_position_count


@defect("M-03 fills on a zero-volume bar")
def test_no_fill_on_zero_volume():
    result = run({A: [bar(1, 100), bar(2, 100, volume=0)]}, {d(1): [buy()]})
    assert result.open_position_count == 0


@defect("M-06 holding_sessions depends on unrelated instruments")
def test_holding_period_independent_of_other_series():
    a = [bar(1, 100), bar(2, 100), bar(4, 100)]
    signals = {d(1): [buy()], d(2): [ExitSignal(A)]}
    alone = run({A: a}, signals)
    mixed = run({A: a, B: [bar(3, 10, name=B)]}, signals)
    assert alone.trades[0].holding_sessions == mixed.trades[0].holding_sessions


def test_close_signal_never_fills_same_session():
    result = run({A: [bar(1, 100)]}, {d(1): [buy()]})
    assert result.open_position_count == 0 and result.unfilled_signal_count == 1


def test_target_gap_and_touch_fills():
    gap = run({A: [bar(1, 100), bar(2, 100), bar(3, 120)]}, {d(1): [buy(stop=90, target=110)]})
    touch = run({A: [bar(1, 100), bar(2, 100, h=110)]}, {d(1): [buy(stop=90, target=110)]})
    assert gap.trades[0].exit_price == 120
    assert touch.trades[0].exit_price == 110


@defect("H-01 CI path filters omit src/")
def test_ci_runs_when_source_changes():
    text = (Path(__file__).parents[1] / ".github/workflows/contract-tests.yml").read_text()
    assert text.count('"src/**"') >= 2