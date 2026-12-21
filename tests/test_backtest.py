from datetime import date, datetime, timezone
from math import sqrt
from statistics import mean, stdev

import pytest

from vtr_trading_desk.backtest import (
    BacktestConfig, BacktestError, CorporateActionSeries, CostModel, EntrySignal,
    ExitSignal, PriceAdjustmentStatus, run_backtest as _run_backtest,
)
from vtr_trading_desk.market_data import DailyBar


def make_bar(day, open_, high, low, close):
    return DailyBar(
        "NSE:TEST", date(2026, 1, day), open_, high, low, close, 10000,
        "synthetic-fixture", datetime(2026, 1, day, 16, tzinfo=timezone.utc),
    )


def setup_bars():
    return {"NSE:TEST": [
        make_bar(1, 100, 103, 99, 102),
        make_bar(2, 103, 108, 102, 107),
        make_bar(3, 107, 109, 104, 106),
        make_bar(4, 105, 106, 98, 100),
    ]}


def config(**kwargs):
    return BacktestConfig(10000, 5000, CostModel(**kwargs))


def sessions(*days):
    return [date(2026, 1, day) for day in days]


def raw_contracts(bars):
    return {instrument: CorporateActionSeries(
        PriceAdjustmentStatus.RAW, frozenset(), frozenset(), True,
    ) for instrument in bars}


def run_backtest(bars, signals, config, **kwargs):
    kwargs.setdefault("corporate_actions", raw_contracts(bars))
    return _run_backtest(bars, signals, config, **kwargs)


def test_close_signal_fills_next_session_open_not_same_close():
    result = run_backtest(
        setup_bars(), {date(2026, 1, 1): [EntrySignal("NSE:TEST", 10, 95)]},
        config(), session_calendar=sessions(1, 2, 3, 4),
    )
    assert len(result.equity_curve) == 4
    assert result.equity_curve[0].cash == 10000
    # Entry occurs at day-2 open (103), not day-1 close (102).
    assert result.trades == ()
    assert result.equity_curve[1].cash == 8970


def test_explicit_exit_signal_executes_next_open_and_books_costs():
    result = run_backtest(
        setup_bars(),
        {
            date(2026, 1, 1): [EntrySignal("NSE:TEST", 10, 95)],
            date(2026, 1, 2): [ExitSignal("NSE:TEST", "test_exit")],
        },
        config(brokerage_bps=10, statutory_bps=5, slippage_bps=10, spread_bps=10),
        session_calendar=sessions(1, 2, 3, 4),
    )
    assert len(result.trades) == 1
    trade = result.trades[0]
    assert trade.entry_price > 103
    assert trade.exit_price < 107
    assert trade.exit_reason == "test_exit"
    assert trade.net_pnl < trade.gross_pnl
    assert result.total_costs > 0


def test_stop_gap_fills_at_open_and_stop_wins_ambiguous_bar():
    bars = {"NSE:TEST": [
        make_bar(1, 100, 101, 99, 100),
        make_bar(2, 100, 103, 98, 101),
        make_bar(3, 90, 96, 88, 93),
    ]}
    result = run_backtest(
        bars, {date(2026, 1, 1): [EntrySignal("NSE:TEST", 10, 95, 110)]}, config(),
        session_calendar=sessions(1, 2, 3),
    )
    assert len(result.trades) == 1
    assert result.trades[0].exit_reason == "stop_gap"
    assert result.trades[0].exit_price == 90


def test_stop_intraday_precedes_target_if_both_touched():
    bars = {"NSE:TEST": [
        make_bar(1, 100, 101, 99, 100),
        make_bar(2, 100, 110, 90, 105),
    ]}
    result = run_backtest(
        bars, {date(2026, 1, 1): [EntrySignal("NSE:TEST", 10, 95, 108)]}, config(),
        session_calendar=sessions(1, 2),
    )
    assert result.trades[0].exit_reason == "stop"


def test_invalid_stop_and_missing_signal_session_rejected():
    with pytest.raises(BacktestError):
        run_backtest(setup_bars(), {date(2026, 1, 1): [EntrySignal("NSE:TEST", 1, 0)]},
                     config(), session_calendar=sessions(1, 2, 3, 4))
    with pytest.raises(BacktestError, match="not in session_calendar"):
        run_backtest(setup_bars(), {date(2026, 2, 1): []}, config(),
                     session_calendar=sessions(1, 2, 3, 4))


def test_cost_model_rejects_negative_costs():
    with pytest.raises(BacktestError):
        CostModel(slippage_bps=-1)


def test_session_calendar_is_required_and_validated():
    bars = setup_bars()
    with pytest.raises(BacktestError, match="explicit session_calendar is required"):
        run_backtest(bars, {}, config())
    with pytest.raises(BacktestError, match="strictly ordered and unique"):
        run_backtest(bars, {}, config(), session_calendar=[date(2026, 1, 2), date(2026, 1, 1)])
    with pytest.raises(BacktestError, match="strictly ordered and unique"):
        run_backtest(bars, {}, config(), session_calendar=[date(2026, 1, 1), date(2026, 1, 1)])
    with pytest.raises(BacktestError, match="outside session_calendar"):
        run_backtest(bars, {}, config(), session_calendar=sessions(1, 2, 3))


def test_notional_and_cash_constraints_reject_oversized_entry():
    result = run_backtest(
        setup_bars(), {date(2026, 1, 1): [EntrySignal("NSE:TEST", 100, 95)]}, config(),
        session_calendar=sessions(1, 2, 3, 4),
    )
    assert all(point.cash == 10000 for point in result.equity_curve)
    assert result.trades == ()


def test_repeatable_run_and_drawdown_metric():
    bars = {"NSE:TEST": [
        make_bar(1, 100, 101, 99, 100),
        make_bar(2, 100, 110, 99, 108),
        make_bar(3, 108, 109, 90, 92),
        make_bar(4, 92, 94, 91, 93),
    ]}
    signals = {date(2026, 1, 1): [EntrySignal("NSE:TEST", 10, 80)]}
    a = run_backtest(bars, signals, config(), session_calendar=sessions(1, 2, 3, 4))
    b = run_backtest(bars, signals, config(), session_calendar=sessions(1, 2, 3, 4))
    assert a == b
    assert a.max_drawdown_pct >= 0

    
def test_entry_rejects_stop_or_target_on_wrong_side_of_actual_fill():
    bars = {"NSE:TEST": [
        make_bar(1, 100, 101, 99, 100),
        make_bar(2, 90, 95, 89, 92),
    ]}
    result = run_backtest(
        bars, {date(2026, 1, 1): [EntrySignal("NSE:TEST", 10, 95, 110)]}, config(),
        session_calendar=sessions(1, 2),
    )
    assert result.rejected_entry_count == 1
    assert result.open_position_count == 0


def test_entry_at_or_below_stop_open_is_rejected_before_slippage():
    for opening in (99.9, 100.0):
        bars = {"NSE:TEST": [
            make_bar(1, 100, 101, 99, 100),
            make_bar(2, opening, opening + 10, opening - 1, opening + 1),
        ]}
        result = run_backtest(
            bars, {date(2026, 1, 1): [EntrySignal("NSE:TEST", 10, 100)]},
            config(slippage_bps=1000), session_calendar=sessions(1, 2),
        )
        assert result.rejected_entry_count == 1
        assert result.open_position_count == 0


def test_entry_above_stop_open_remains_valid():
    bars = {"NSE:TEST": [
        make_bar(1, 100, 101, 99, 100),
        make_bar(2, 101, 103, 100.5, 102),
    ]}
    result = run_backtest(
        bars, {date(2026, 1, 1): [EntrySignal("NSE:TEST", 1, 100)]},
        config(slippage_bps=100), session_calendar=sessions(1, 2),
    )
    assert result.rejected_entry_count == 0
    assert result.open_position_count == 1


def test_sharpe_and_sortino_use_annualised_return_denominators():
    bars = {"NSE:TEST": [
        make_bar(1, 100, 100, 100, 100),
        make_bar(2, 100, 104, 100, 104),
        make_bar(3, 104, 104, 101, 101),
        make_bar(4, 101, 107, 101, 107),
        make_bar(5, 107, 107, 103, 103),
        make_bar(6, 103, 110, 103, 110),
    ]}
    result = run_backtest(
        bars, {date(2026, 1, 1): [EntrySignal("NSE:TEST", 10, 50)]}, config(),
        session_calendar=sessions(1, 2, 3, 4, 5, 6),
    )
    equities = [point.equity for point in result.equity_curve]
    returns = [current / previous - 1 for previous, current in zip(equities, equities[1:])]
    annualized_mean = mean(returns) * 252
    annualized_deviation = stdev(returns) * sqrt(252)
    downside_deviation = sqrt(mean(min(value, 0.0) ** 2 for value in returns))
    annualized_downside_deviation = downside_deviation * sqrt(252)
    assert result.sharpe_ratio == pytest.approx(annualized_mean / annualized_deviation)
    assert result.sortino_ratio == pytest.approx(annualized_mean / annualized_downside_deviation)


def test_filled_notional_includes_adverse_execution_costs():
    bars = {"NSE:TEST": [
        make_bar(1, 100, 101, 99, 100),
        make_bar(2, 100, 105, 99, 103),
    ]}
    result = run_backtest(
        bars, {date(2026, 1, 1): [EntrySignal("NSE:TEST", 50, 90)]},
        BacktestConfig(10000, 5000, CostModel(slippage_bps=100)),
        session_calendar=sessions(1, 2),
    )
    assert result.rejected_entry_count == 1
    assert result.open_position_count == 0


def test_exit_takes_precedence_over_same_day_entry():
    result = run_backtest(
        setup_bars(),
        {
            date(2026, 1, 1): [EntrySignal("NSE:TEST", 1, 90)],
            date(2026, 1, 2): [EntrySignal("NSE:TEST", 1, 90), ExitSignal("NSE:TEST")],
        },
        config(), session_calendar=sessions(1, 2, 3, 4),
    )
    assert result.filled_entry_count == 1
    assert result.filled_exit_count == 1
    assert result.cancelled_signal_count == 1


def test_performance_metrics_and_unfilled_end_signal_are_reported():
    result = run_backtest(
        setup_bars(),
        {
            date(2026, 1, 1): [EntrySignal("NSE:TEST", 10, 95)],
            date(2026, 1, 3): [ExitSignal("NSE:TEST", "metric_test_exit")],
            date(2026, 1, 4): [EntrySignal("NSE:TEST", 1, 90)],
        },
        config(), session_calendar=sessions(1, 2, 3, 4),
    )
    assert result.gross_realized_pnl != 0
    assert result.net_realized_pnl == pytest.approx(sum(t.net_pnl for t in result.trades))
    assert 0 <= result.win_rate_pct <= 100
    assert result.average_holding_sessions >= 0
    assert result.turnover_ratio > 0
    assert result.annualized_volatility_pct >= 0
    assert result.open_position_count == 0
    assert result.unfilled_signal_count == 1


def test_metrics_handle_no_completed_trades_without_inventing_profit_factor():
    result = run_backtest(setup_bars(), {}, config(), session_calendar=sessions(1, 2, 3, 4))
    assert result.profit_factor is None
    assert result.sharpe_ratio is None
    assert result.sortino_ratio is None
    assert result.win_rate_pct == 0
