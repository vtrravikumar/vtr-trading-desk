from datetime import date, datetime, timezone

import pytest

from vtr_trading_desk.backtest import (
    BacktestConfig, BacktestError, CostModel, EntrySignal, ExitSignal, run_backtest,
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


def test_close_signal_fills_next_session_open_not_same_close():
    result = run_backtest(
        setup_bars(), {date(2026, 1, 1): [EntrySignal("NSE:TEST", 10, 95)]},
        config(),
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
        make_bar(2, 90, 102, 88, 95),
    ]}
    result = run_backtest(
        bars, {date(2026, 1, 1): [EntrySignal("NSE:TEST", 10, 95, 100)]}, config(),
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
    )
    assert result.trades[0].exit_reason == "stop"


def test_invalid_stop_and_missing_signal_session_rejected():
    with pytest.raises(BacktestError):
        run_backtest(setup_bars(), {date(2026, 1, 1): [EntrySignal("NSE:TEST", 1, 0)]}, config())
    with pytest.raises(BacktestError, match="no market session"):
        run_backtest(setup_bars(), {date(2026, 2, 1): []}, config())


def test_cost_model_rejects_negative_costs():
    with pytest.raises(BacktestError):
        CostModel(slippage_bps=-1)


def test_notional_and_cash_constraints_reject_oversized_entry():
    result = run_backtest(
        setup_bars(), {date(2026, 1, 1): [EntrySignal("NSE:TEST", 100, 95)]}, config(),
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
    a = run_backtest(bars, signals, config())
    b = run_backtest(bars, signals, config())
    assert a == b
    assert a.max_drawdown_pct >= 0
