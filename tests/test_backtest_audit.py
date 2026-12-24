"""Audit of the backtesting engine. Synthetic, deterministic fixtures only.

Strict xfail = confirmed defect or missing control; the assertion states the
desired behaviour, so a fix turns it into XPASS and fails the run until the
marker is removed. Unmarked tests verify or pin current behaviour.
"""
from datetime import date, datetime, timedelta, timezone
from fractions import Fraction
from math import sqrt
from pathlib import Path
from statistics import mean, stdev

import pytest

from vtr_trading_desk.backtest import (
    BacktestConfig, BacktestError, CorporateAction, CorporateActionSeries,
    CorporateActionType, CostModel, EntrySignal, ExitSignal, OHLCField,
    PriceAdjustmentStatus, run_backtest,
)
from vtr_trading_desk.market_data import DailyBar
from vtr_trading_desk.risk import StrategyFamily

A, B = "NSE:AAA", "NSE:BBB"


def d(n):
    return date(2026, 1, 1) + timedelta(days=n - 1)


def bar(n, o, h=None, l=None, c=None, *, name=A, volume=10_000,
        lower_circuit=None, upper_circuit=None, open_lock_side=None, close_lock_side=None):
    c = o if c is None else c
    h = max(o, c) if h is None else h
    l = min(o, c) if l is None else l
    return DailyBar(name, d(n), o, h, l, c, volume, "synthetic",
                    datetime(2026, 1, 1, 16, tzinfo=timezone.utc) + timedelta(days=n - 1),
                    lower_circuit, upper_circuit, open_lock_side, close_lock_side)


def buy(name=A, qty=10, stop=50, target=None, family=StrategyFamily.SWING):
    return EntrySignal(name, qty, stop, target, family)


def raw_contracts(bars, actions=None):
    actions = actions or {}
    return {instrument: CorporateActionSeries(
        PriceAdjustmentStatus.RAW, frozenset(), frozenset(), True,
        tuple(actions.get(instrument, ())),
    ) for instrument in bars}


def run(bars, signals, cash=10_000, cap=None, *, session_calendar,
        max_mark_age_sessions=1, max_participation_rate=None, family_cash_allocations=None,
        corporate_actions=None, **costs):
    if corporate_actions is None:
        corporate_actions = raw_contracts(bars)
    return run_backtest(
        bars, signals, BacktestConfig(cash, cap or cash, CostModel(**costs), max_mark_age_sessions,
                       max_participation_rate, family_cash_allocations),
        session_calendar=session_calendar,
        corporate_actions=corporate_actions,
    )


def defect(finding):
    return pytest.mark.xfail(strict=True, reason=finding)


def wavy():
    closes = [100, 100, 104, 101, 107, 103, 110]
    return run({A: [bar(i, 100, c=c) for i, c in enumerate(closes, 1)]},
               {d(1): [buy()]}, session_calendar=[d(i) for i in range(1, 8)])


def returns(result):
    eq = [p.equity for p in result.equity_curve]
    return [b / a - 1 for a, b in zip(eq, eq[1:])]


def test_sharpe_is_annualised():
    result = wavy()
    r = returns(result)
    assert result.sharpe_ratio == pytest.approx(mean(r) / stdev(r) * sqrt(252))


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
                 session_calendar=[d(i) for i in range(1, 5)],
                 brokerage_bps=10, slippage_bps=10)
    assert result.final_equity == pytest.approx(10_000 + result.net_realized_pnl)
    t = result.trades[0]
    assert result.total_costs == pytest.approx(t.entry_cost + t.exit_cost)


def test_open_position_equity_is_net_of_estimated_exit_costs():
    result = run({A: [bar(1, 100), bar(2, 100)]}, {d(1): [buy()]},
                 session_calendar=[d(1), d(2)], brokerage_bps=100)
    point = result.equity_curve[-1]
    assert result.final_equity == pytest.approx(9_980)
    assert point.gross_equity == pytest.approx(9_990)
    assert point.equity == pytest.approx(9_980)
    assert result.net_realized_pnl == 0
    assert point.net_unrealized_pnl == pytest.approx(-20)
    assert point.estimated_exit_costs == pytest.approx(10)
    assert result.net_unrealized_pnl == pytest.approx(-20)


def test_gross_pnl_is_already_net_of_slippage():
    result = run({A: [bar(1, 100), bar(2, 100), bar(3, 100)]},
                 {d(1): [buy()], d(2): [ExitSignal(A)]},
                 session_calendar=[d(1), d(2), d(3)], slippage_bps=100)
    assert result.gross_realized_pnl == pytest.approx(-20)
    assert result.total_costs == 0


def test_expectancy_equals_mean_net_pnl_of_closed_trades():
    bars = {A: [bar(1, 100), bar(2, 100), bar(3, 110), bar(4, 110)]}
    result = run(
        bars, {d(1): [buy(qty=10, stop=99)], d(2): [ExitSignal(A)]},
        session_calendar=[d(1), d(2), d(3), d(4)],
    )
    assert result.expectancy == pytest.approx(sum(t.net_pnl for t in result.trades) / len(result.trades))


def test_entry_expires_if_next_exchange_session_has_no_instrument_bar():
    calendar = [d(1), d(2), d(3)]
    bars = {A: [bar(1, 100), bar(3, 200)], B: [bar(i, 10, name=B) for i in (1, 2, 3)]}
    result = run(bars, {d(1): [buy()]}, session_calendar=calendar)
    assert result.filled_entry_count == 0
    assert result.expired_entry_count == 1
    assert result.rejected_entry_count == 0


def test_exchange_holiday_not_in_calendar_does_not_expire_entry():
    calendar = [d(1), d(3), d(4)]  # d(2) is an exchange holiday
    bars = {A: [bar(1, 100), bar(3, 100), bar(4, 105)],
            B: [bar(i, 10, name=B) for i in (1, 3, 4)]}
    result = run(bars, {d(1): [buy()]}, session_calendar=calendar)
    assert result.filled_entry_count == 1
    assert result.expired_entry_count == 0
    assert result.equity_curve[1].session_date == d(3)


def test_missing_instrument_bar_on_calendar_session_is_not_treated_as_holiday():
    calendar = [d(1), d(2), d(3)]
    bars = {A: [bar(1, 100), bar(3, 100)], B: [bar(i, 10, name=B) for i in (1, 2, 3)]}
    result = run(bars, {d(1): [buy()]}, session_calendar=calendar)
    assert result.expired_entry_count == 1
    assert result.filled_entry_count == 0


def test_entry_on_session_without_instrument_bar_is_rejected():
    calendar = [d(1), d(2), d(3)]
    bars = {A: [bar(3, 100)], B: [bar(i, 10, name=B) for i in (1, 2, 3)]}
    result = run(bars, {d(1): [buy()]}, session_calendar=calendar)
    assert result.rejected_entry_count == 1
    assert result.expired_entry_count == 0
    assert result.unfilled_signal_count == 0


def test_pending_exit_takes_precedence_and_persists_through_missing_bar():
    calendar = [d(i) for i in range(1, 6)]
    bars = {A: [bar(1, 100), bar(2, 100), bar(4, 90), bar(5, 80)],
            B: [bar(i, 10, name=B) for i in range(1, 6)]}
    signals = {
        d(1): [buy()],
        d(2): [ExitSignal(A, "approved_exit")],
        d(3): [buy(A, qty=1, stop=50)],
    }
    result = run(bars, signals, session_calendar=calendar)
    assert len(result.trades) == 1 and result.trades[0].exit_reason == "approved_exit"
    assert result.filled_entry_count == 1 and result.filled_exit_count == 1
    assert result.rejected_entry_count == 1  # Entry had no bar on its signal session.
    assert result.cancelled_signal_count == 0
    assert result.pending_exit_count == 0


def test_exit_precedence_is_independent_of_signal_list_order():
    calendar = [d(i) for i in range(1, 5)]
    bars = {A: [bar(1, 100), bar(2, 100), bar(3, 100), bar(4, 100)]}
    batch_a = [buy(A, qty=1, stop=50), ExitSignal(A, "exit")]
    batch_b = list(reversed(batch_a))
    first = run(bars, {d(1): [buy(A, qty=1, stop=50)], d(2): batch_a},
                session_calendar=calendar)
    second = run(bars, {d(1): [buy(A, qty=1, stop=50)], d(2): batch_b},
                 session_calendar=calendar)
    assert first.trades == second.trades
    assert first.cancelled_signal_count == second.cancelled_signal_count == 1
    assert first.filled_entry_count == second.filled_entry_count == 1
    assert first.filled_exit_count == second.filled_exit_count == 1


def test_repeated_exit_signals_choose_deterministic_reason_and_count_cancellation():
    calendar = [d(i) for i in range(1, 5)]
    bars = {A: [bar(i, 100, name=A) for i in range(1, 5)]}
    signals = {d(1): [buy()], d(2): [ExitSignal(A, "z_reason"), ExitSignal(A, "a_reason")]}
    result = run(bars, signals, session_calendar=calendar)
    assert result.trades[0].exit_reason == "a_reason"
    assert result.cancelled_signal_count == 1


def test_exit_remains_explicitly_pending_at_end_of_calendar():
    calendar = [d(1), d(2), d(3)]
    bars = {A: [bar(1, 100), bar(2, 100)]}
    result = run(bars, {d(1): [buy()], d(2): [ExitSignal(A, "end_pending")]},
                 session_calendar=calendar)
    assert result.pending_exit_count == 1
    assert result.pending_exit_instrument_ids == (A,)
    assert result.unfilled_signal_count == 1


def test_consecutive_price_observations_keep_mark_age_zero():
    calendar = [d(i) for i in range(1, 4)]
    bars = {A: [bar(i, 100 + i) for i in range(1, 4)]}
    result = run(bars, {d(1): [buy()]}, session_calendar=calendar)
    assert [point.mark_ages for point in result.equity_curve] == [
        (), ((A, d(2), 0),), ((A, d(3), 0),),
    ]


def test_missing_instrument_bar_increments_mark_age_by_exchange_sessions():
    calendar = [d(i) for i in range(1, 6)]
    bars = {A: [bar(1, 100), bar(2, 101), bar(5, 104)]}
    result = run(bars, {d(1): [buy()]}, session_calendar=calendar, max_mark_age_sessions=2)
    assert result.equity_curve[1].mark_ages == ((A, d(2), 0),)
    assert result.equity_curve[2].mark_ages == ((A, d(2), 1),)
    assert result.equity_curve[3].mark_ages == ((A, d(2), 2),)
    assert result.equity_curve[4].mark_ages == ((A, d(5), 0),)


def test_omitted_exchange_holiday_does_not_increase_mark_age():
    calendar = [d(1), d(3), d(4)]  # d(2) is not an exchange session.
    bars = {A: [bar(1, 100), bar(3, 103), bar(4, 104)]}
    result = run(bars, {d(1): [buy()]}, session_calendar=calendar)
    assert [point.mark_ages for point in result.equity_curve] == [
        (), ((A, d(3), 0),), ((A, d(4), 0),),
    ]


def test_stale_mark_breach_fails_with_instrument_date_and_age():
    calendar = [d(i) for i in range(1, 5)]
    bars = {A: [bar(1, 100), bar(2, 101)], B: [bar(i, 10, name=B) for i in range(1, 5)]}
    with pytest.raises(ValueError, match=r"NSE:AAA.*2026-01-02.*mark age 2 exchange sessions"):
        run(bars, {d(1): [buy()]}, session_calendar=calendar)


def test_stale_position_fails_before_it_can_inflate_equity_or_suppress_drawdown():
    calendar = [d(i) for i in range(1, 5)]
    bars = {A: [bar(1, 100), bar(2, 101)], B: [bar(i, 10, name=B) for i in range(1, 5)]}
    with pytest.raises(ValueError, match="stale mark"):
        run(bars, {d(1): [buy()]}, session_calendar=calendar)


def test_new_entry_is_blocked_when_another_position_breaches_mark_age():
    calendar = [d(i) for i in range(1, 5)]
    bars = {A: [bar(1, 100), bar(2, 101)], B: [bar(i, 10, name=B) for i in range(1, 5)]}
    signals = {d(1): [buy(A)], d(3): [buy(B)]}
    with pytest.raises(ValueError, match="stale mark for NSE:AAA"):
        run(bars, signals, session_calendar=calendar)


def test_instruments_track_mark_age_independently():
    calendar = [d(i) for i in range(1, 5)]
    bars = {A: [bar(1, 100), bar(2, 101), bar(4, 103)], B: [bar(i, 10, name=B) for i in range(1, 5)]}
    result = run(bars, {d(1): [buy(A), buy(B, stop=5)]}, session_calendar=calendar)
    assert result.equity_curve[1].mark_ages == ((A, d(2), 0), (B, d(2), 0))
    assert result.equity_curve[2].mark_ages == ((A, d(2), 1), (B, d(3), 0))
    assert result.equity_curve[3].mark_ages == ((A, d(4), 0), (B, d(4), 0))


def action(action_id, kind, effective_day, *, sequence=0, ratio=None, dividend=None, instrument=A):
    return CorporateAction(
        action_id, instrument, kind, d(effective_day), sequence, "synthetic exchange notice",
        share_ratio=ratio, cash_per_share=dividend,
    )


def adjusted_contract(bars, actions, adjusted_types):
    fields = frozenset(OHLCField)
    return {instrument: CorporateActionSeries(
        PriceAdjustmentStatus.ADJUSTED, frozenset(adjusted_types), fields, True,
        tuple(actions.get(instrument, ())),
    ) for instrument in bars}


def test_split_preserves_value_and_transforms_position_stop_target_and_pending_exit():
    calendar = [d(i) for i in range(1, 5)]
    bars = {A: [bar(1, 100), bar(2, 100), bar(3, 50, h=54, l=46), bar(4, 50)]}
    split = action("split-2-for-1", CorporateActionType.SPLIT, 3, ratio=Fraction(2, 1))
    result = run(
        bars, {d(1): [buy(qty=10, stop=90, target=110)], d(3): [ExitSignal(A, "post_split_exit")]},
        session_calendar=calendar, corporate_actions=raw_contracts(bars, {A: [split]}),
    )
    # Quantity doubles, cost basis and protective levels halve; no false loss.
    assert result.trades[0].quantity == 20
    assert result.trades[0].entry_price == 50
    assert result.trades[0].exit_price == 50
    assert result.trades[0].gross_pnl == 0
    assert result.equity_curve[2].market_value == 1_000
    assert result.corporate_action_records[0].outcome == "applied_from_event"


def test_split_adjusted_stop_and_target_levels_keep_their_economic_meaning():
    calendar = [d(1), d(2), d(3)]
    bars = {A: [bar(1, 100), bar(2, 100), bar(3, 50, h=56, l=46)]}
    split = action("protective-level-split", CorporateActionType.SPLIT, 3,
                   ratio=Fraction(2, 1))
    result = run(bars, {d(1): [buy(qty=10, stop=90, target=110)]},
                 session_calendar=calendar, corporate_actions=raw_contracts(bars, {A: [split]}))
    assert result.trades[0].exit_reason == "target"
    assert result.trades[0].exit_price == 55


def test_bonus_issue_preserves_position_value():
    calendar = [d(1), d(2), d(3)]
    bars = {A: [bar(1, 100), bar(2, 100), bar(3, 50)]}
    bonus = action("bonus-1-for-1", CorporateActionType.BONUS, 3, ratio=Fraction(2, 1))
    result = run(bars, {d(1): [buy(qty=4, stop=80)]}, session_calendar=calendar,
                 corporate_actions=raw_contracts(bars, {A: [bonus]}))
    assert result.open_position_count == 1
    assert result.equity_curve[-1].market_value == 400
    assert result.equity_curve[-1].equity == pytest.approx(10_000)
    assert result.risk_state_snapshot.families[0].open_positions[0].quantity == 8
    assert result.risk_state_snapshot.families[0].open_positions[0].stop_price == 40


def test_reverse_split_fractional_entitlement_fails_without_rounding_or_discarding_value():
    calendar = [d(1), d(2), d(3)]
    bars = {A: [bar(1, 30), bar(2, 30), bar(3, 90)]}
    reverse = action("reverse-1-for-3", CorporateActionType.REVERSE_SPLIT, 3,
                     ratio=Fraction(1, 3))
    with pytest.raises(BacktestError, match="fractional entitlement.*cash-in-lieu is unsupported"):
        run(bars, {d(1): [buy(qty=10, stop=20)]}, session_calendar=calendar,
            corporate_actions=raw_contracts(bars, {A: [reverse]}))


def test_reverse_split_exact_entitlement_transforms_quantity_and_prices():
    calendar = [d(1), d(2), d(3)]
    bars = {A: [bar(1, 30), bar(2, 30), bar(3, 90)]}
    reverse = action("reverse-1-for-3", CorporateActionType.REVERSE_SPLIT, 3,
                     ratio=Fraction(1, 3))
    result = run(bars, {d(1): [buy(qty=9, stop=20, target=40)]}, session_calendar=calendar,
                 corporate_actions=raw_contracts(bars, {A: [reverse]}))
    assert result.equity_curve[-1].market_value == 270
    assert result.open_position_count == 1


def test_cash_dividend_credits_entitled_quantity_once_on_ex_date():
    calendar = [d(1), d(2), d(3), d(4)]
    bars = {A: [bar(1, 100), bar(2, 100), bar(3, 98), bar(4, 98)]}
    dividend = action("div-2", CorporateActionType.CASH_DIVIDEND, 3, dividend=2.0)
    result = run(bars, {d(1): [buy(qty=10, stop=80)]}, session_calendar=calendar,
                 corporate_actions=raw_contracts(bars, {A: [dividend]}))
    assert result.equity_curve[2].cash == 9_000 + 20
    assert result.equity_curve[2].equity == pytest.approx(10_000)
    assert result.equity_curve[3].cash == 9_020
    assert result.corporate_action_records[0].outcome == "applied_from_event"


def test_actions_already_in_adjusted_ohlc_are_recorded_but_not_applied_twice():
    calendar = [d(1), d(2), d(3)]
    bars = {A: [bar(1, 50), bar(2, 50), bar(3, 50)]}
    split = action("historical-adjusted-split", CorporateActionType.SPLIT, 3,
                   ratio=Fraction(2, 1))
    contract = adjusted_contract(bars, {A: [split]}, {CorporateActionType.SPLIT})
    result = run(bars, {d(1): [buy(qty=10, stop=40)]}, session_calendar=calendar,
                 corporate_actions=contract)
    assert result.equity_curve[-1].market_value == 500
    assert result.corporate_action_records[0].outcome == "already_in_adjusted_ohlc"


def test_missing_adjustment_status_and_partial_adjusted_ohlc_are_rejected():
    bars = {A: [bar(1, 100), bar(2, 100)]}
    with pytest.raises(BacktestError, match="explicit corporate_actions"):
        run_backtest(bars, {}, BacktestConfig(10_000, 10_000), session_calendar=[d(1), d(2)])
    with pytest.raises(BacktestError, match="open, high, low and close"):
        CorporateActionSeries(
            PriceAdjustmentStatus.ADJUSTED, frozenset({CorporateActionType.SPLIT}),
            frozenset({OHLCField.CLOSE}), True,
        )
    with pytest.raises(BacktestError, match="event history must be explicitly complete"):
        CorporateActionSeries(PriceAdjustmentStatus.RAW, frozenset(), frozenset(), False)


def test_invalid_duplicate_and_unsupported_actions_fail_clearly():
    bars = {A: [bar(1, 100), bar(2, 100), bar(3, 50)]}
    split = action("duplicate-id", CorporateActionType.SPLIT, 3, ratio=Fraction(2, 1))
    with pytest.raises(BacktestError, match="duplicate corporate action id"):
        run(bars, {}, session_calendar=[d(1), d(2), d(3)],
            corporate_actions=raw_contracts(bars, {A: [split, split]}))
    with pytest.raises(BacktestError, match="unsupported corporate action type"):
        CorporateAction("unknown", A, "merger", d(3), 0, "synthetic notice")
    with pytest.raises(BacktestError, match="share_ratio must exceed one"):
        CorporateAction("bad-ratio", A, CorporateActionType.SPLIT, d(3), 0,
                        "synthetic notice", share_ratio=Fraction(1, 1))
    with pytest.raises(BacktestError, match="source provenance"):
        CorporateAction("missing-source", A, CorporateActionType.CASH_DIVIDEND, d(3), 0,
                        "", cash_per_share=1.0)


def test_same_date_actions_follow_sequence_and_dividend_uses_post_split_quantity():
    calendar = [d(1), d(2), d(3)]
    bars = {A: [bar(1, 100), bar(2, 100), bar(3, 49)]}
    split = action("same-day-split", CorporateActionType.SPLIT, 3,
                   sequence=1, ratio=Fraction(2, 1))
    dividend = action("same-day-div", CorporateActionType.CASH_DIVIDEND, 3,
                      sequence=2, dividend=1.0)
    result = run(bars, {d(1): [buy(qty=10, stop=80)]}, session_calendar=calendar,
                 corporate_actions=raw_contracts(bars, {A: [dividend, split]}))
    assert result.equity_curve[-1].cash == 9_020
    assert result.equity_curve[-1].market_value == 980
    assert [record.action_id for record in result.corporate_action_records] == [
        "same-day-split", "same-day-div",
    ]


def test_pending_entry_is_transformed_before_ex_date_execution():
    calendar = [d(1), d(2), d(3)]
    bars = {A: [bar(1, 100), bar(2, 50), bar(3, 50)]}
    split = action("entry-date-split", CorporateActionType.SPLIT, 2,
                   ratio=Fraction(2, 1))
    result = run(bars, {d(1): [buy(qty=10, stop=90, target=110)]}, session_calendar=calendar,
                 corporate_actions=raw_contracts(bars, {A: [split]}))
    assert result.filled_entry_count == 1
    assert result.equity_curve[1].market_value == 1_000
    assert result.corporate_action_records[0].outcome == "applied_from_event"


def test_pending_exit_survives_split_and_missing_bar_until_next_valid_bar():
    calendar = [d(1), d(2), d(3), d(4)]
    bars = {A: [bar(1, 100), bar(2, 100), bar(4, 50)]}
    split = action("pending-exit-split", CorporateActionType.SPLIT, 3, ratio=Fraction(2, 1))
    result = run(
        bars, {d(1): [buy(qty=10, stop=80)], d(2): [ExitSignal(A, "after_split")]},
        session_calendar=calendar, corporate_actions=raw_contracts(bars, {A: [split]}),
    )
    assert result.filled_exit_count == 1
    assert result.trades[0].quantity == 20
    assert result.trades[0].exit_price == 50
    assert result.pending_exit_count == 0


def test_split_does_not_create_a_loss():
    bars = {A: [bar(1, 500), bar(2, 500), bar(3, 100)]}
    split = action("split-1-for-5", CorporateActionType.SPLIT, 3, ratio=Fraction(5, 1))
    result = run(bars, {d(1): [buy(stop=450)]}, session_calendar=[d(1), d(2), d(3)],
                 corporate_actions=raw_contracts(bars, {A: [split]}))
    assert result.final_equity == pytest.approx(10_000)


def test_risk_per_trade_limit():
    result = run({A: [bar(1, 1000), bar(2, 1000)]}, {d(1): [buy(qty=25, stop=500)]},
                 cash=125_000, cap=25_000, session_calendar=[d(1), d(2)])  # planned risk 12,500 against a 625 limit
    assert result.open_position_count == 0
    assert result.risk_decisions[0].reason_code == "TRADE_RISK_LIMIT"


def test_max_five_positions():
    names = [f"NSE:{i}" for i in range(6)]
    bars = {n: [bar(1, 100, name=n), bar(2, 100, name=n)] for n in names}
    result = run(bars, {d(1): [buy(n, qty=1, stop=99) for n in names]},
                 cash=125_000, cap=25_000, session_calendar=[d(1), d(2)])
    assert result.open_position_count <= 5
    assert [decision.reason_code for decision in result.risk_decisions].count("CONCURRENT_POSITION_LIMIT") == 1


def test_six_simultaneous_entries_cannot_bypass_family_caps():
    names = [f"NSE:SIM{i}" for i in range(6)]
    bars = {name: [bar(1, 100, name=name), bar(2, 100, name=name)] for name in names}
    result = run(bars, {d(1): [buy(name, qty=1, stop=99) for name in names]},
                 session_calendar=[d(1), d(2)])
    assert result.open_position_count == 5
    assert len(result.risk_decisions) == 6
    assert [item.reason_code for item in result.risk_decisions].count("CONCURRENT_POSITION_LIMIT") == 1


def test_daily_loss_from_gap_and_costs_blocks_entry_but_does_not_block_exit():
    calendar = [d(1), d(2), d(3)]
    bars = {
        A: [bar(1, 100), bar(2, 100), bar(3, 80)],
        B: [bar(1, 10, name=B), bar(2, 10, name=B), bar(3, 10, name=B)],
    }
    signals = {
        d(1): [buy(A, qty=100, stop=99)],
        d(2): [ExitSignal(A, "risk_reducing_exit"), buy(B, qty=1, stop=9)],
    }
    result = run(bars, signals, cash=25_000, cap=25_000, session_calendar=calendar,
                 brokerage_bps=10, statutory_bps=5, slippage_bps=50, spread_bps=10)
    assert result.filled_exit_count == 1
    assert result.trades[0].exit_reason == "risk_reducing_exit"
    assert result.risk_decisions[1].reason_code == "DAILY_LOSS_LIMIT"
    assert result.risk_decisions[1].daily_loss >= 1_875
    assert result.open_position_count == 0


def test_family_cash_ledgers_do_not_borrow_from_each_other():
    calendar = [d(1), d(2)]
    bars = {A: [bar(1, 100), bar(2, 100)], B: [bar(1, 10, name=B), bar(2, 10, name=B)]}
    result = run(
        bars,
        {d(1): [buy(A, qty=110, stop=90, family=StrategyFamily.SWING),
                buy(B, qty=90, stop=9, family=StrategyFamily.POSITIONAL)]},
        cash=20_000, cap=20_000, session_calendar=calendar,
        family_cash_allocations={StrategyFamily.SWING: 10_000, StrategyFamily.POSITIONAL: 10_000},
    )
    assert result.rejected_entry_count == 1
    assert result.filled_entry_count == 1
    balances = dict(result.family_cash_balances)
    assert balances[StrategyFamily.SWING] == pytest.approx(10_000)
    assert balances[StrategyFamily.POSITIONAL] == pytest.approx(9_100)
    assert result.equity_curve[-1].cash == pytest.approx(19_100)
    assert dict(result.equity_curve[-1].family_cash_balances) == balances


def test_family_cash_allocations_must_be_complete_and_reconcile():
    with pytest.raises(BacktestError, match="specify Swing and Positional exactly"):
        BacktestConfig(20_000, 20_000, family_cash_allocations={StrategyFamily.SWING: 20_000})
    with pytest.raises(BacktestError, match="sum to initial_cash"):
        BacktestConfig(20_000, 20_000, family_cash_allocations={
            StrategyFamily.SWING: 10_000, StrategyFamily.POSITIONAL: 9_000,
        })


def test_swing_halt_does_not_block_positional_entry():
    calendar = [d(1), d(2), d(3)]
    bars = {
        A: [bar(1, 100), bar(2, 100), bar(3, 80)],
        B: [bar(1, 10, name=B), bar(2, 10, name=B), bar(3, 10, name=B)],
    }
    signals = {
        d(1): [buy(A, qty=100, stop=99, family=StrategyFamily.SWING)],
        d(2): [ExitSignal(A), buy(B, qty=1, stop=9, family=StrategyFamily.POSITIONAL)],
    }
    result = run(bars, signals, cash=25_000, cap=25_000, session_calendar=calendar)
    assert result.filled_exit_count == 1
    assert result.risk_decisions[1].family == StrategyFamily.POSITIONAL
    assert result.risk_decisions[1].accepted
    assert result.open_position_count == 1
    assert result.risk_state_snapshot.families[0].current_equity < 125_000
    assert result.risk_state_snapshot.families[1].current_equity == 125_000


def test_risk_decision_uses_slipped_fill_and_estimated_costs():
    bars = {A: [bar(1, 100), bar(2, 100)]}
    result = run(bars, {d(1): [buy(qty=10, stop=94)]},
                 session_calendar=[d(1), d(2)], slippage_bps=100,
                 brokerage_bps=10, statutory_bps=5, spread_bps=10)
    decision = result.risk_decisions[0]
    expected_fill = 101.05
    expected_entry_fee = expected_fill * 10 * 0.0015
    stop_fill = 94 * (1 - 0.0105)
    expected_stop_cost = (94 - stop_fill) * 10 + stop_fill * 10 * 0.0015
    assert decision.planned_risk == pytest.approx(
        (expected_fill - 94) * 10 + expected_entry_fee + expected_stop_cost,
    )


def test_drawdown_halt():
    from vtr_trading_desk.risk import RiskWall, StrategyFamily
    risk_wall = RiskWall()
    risk_wall.begin_session(d(1), {family: 125_000 for family in StrategyFamily})
    risk_wall.update_equity(StrategyFamily.SWING, d(1), 140_000)
    result = risk_wall.evaluate_entry(
        family=StrategyFamily.SWING, instrument_id=A, quantity=1,
        open_price=100, fill_price=100, stop_price=50,
        entry_cost=0, stop_exit_cost=0, current_equity=130_000, session_date=d(1),
    )
    assert result.reason_code == "DRAWDOWN_LIMIT"


def test_reject_entry_when_open_is_below_stop():
    result = run({A: [bar(1, 101), bar(2, 99.9)]}, {d(1): [buy(stop=100)]},
                 session_calendar=[d(1), d(2)], slippage_bps=100)
    assert result.trades == ()


def test_signal_order_does_not_change_result():
    bars = {n: [bar(i, 100, name=n) for i in range(1, 4)] for n in (A, B)}
    def go(second):
        return run(bars, {d(1): [buy(A, qty=90, stop=99)], d(2): second},
                   cash=10_000, cap=10_000, session_calendar=[d(1), d(2), d(3)])
    exit_a, buy_b = ExitSignal(A), buy(B, qty=90, stop=99)
    assert go([exit_a, buy_b]).open_position_count == go([buy_b, exit_a]).open_position_count


def test_no_fill_on_zero_volume():
    result = run({A: [bar(1, 100), bar(2, 100, volume=0)]}, {d(1): [buy()]},
                 session_calendar=[d(1), d(2)])
    assert result.open_position_count == 0


def test_participation_cap_rejects_oversized_entry_without_partial_fill():
    bars = {A: [bar(1, 100), bar(2, 100, volume=1_000)]}
    result = run(
        bars, {d(1): [buy(qty=51, stop=99)]},
        session_calendar=[d(1), d(2)], max_participation_rate=0.05,
    )
    assert result.rejected_entry_count == 1
    assert result.filled_entry_count == 0
    assert result.open_position_count == 0


def test_participation_cap_allows_entry_at_exact_boundary():
    bars = {A: [bar(1, 100), bar(2, 100, volume=1_000)]}
    result = run(
        bars, {d(1): [buy(qty=50, stop=99)]},
        session_calendar=[d(1), d(2)], max_participation_rate=0.05,
    )
    assert result.filled_entry_count == 1
    assert result.open_position_count == 1


def test_participation_cap_must_be_between_zero_and_one():
    with pytest.raises(BacktestError, match="max_participation_rate"):
        BacktestConfig(10_000, 5_000, max_participation_rate=0)
    with pytest.raises(BacktestError, match="max_participation_rate"):
        BacktestConfig(10_000, 5_000, max_participation_rate=1.01)


def test_unset_participation_cap_preserves_legacy_liquidity_screening():
    bars = {A: [bar(1, 100), bar(2, 100, volume=10)]}
    result = run(
        bars, {d(1): [buy(qty=10, stop=99)]},
        session_calendar=[d(1), d(2)], max_participation_rate=None,
    )
    assert result.filled_entry_count == 1
    assert result.open_position_count == 1


def test_side_specific_and_fixed_cost_schedule_reconciles_both_sides():
    bars = {A: [bar(1, 100), bar(2, 100), bar(3, 110)]}
    result = run(
        bars, {d(1): [buy(qty=10, stop=99)], d(2): [ExitSignal(A)]},
        session_calendar=[d(1), d(2), d(3)],
        buy_fee_bps=10, sell_fee_bps=20, buy_fixed_fee=5, sell_fixed_fee=12,
    )
    trade = result.trades[0]
    expected_entry = trade.entry_price * 10 * 0.001 + 5
    expected_exit = trade.exit_price * 10 * 0.002 + 12
    assert trade.entry_cost == pytest.approx(expected_entry)
    assert trade.exit_cost == pytest.approx(expected_exit)
    assert result.total_costs == pytest.approx(expected_entry + expected_exit)
    assert trade.net_pnl == pytest.approx(trade.gross_pnl - expected_entry - expected_exit)


def test_cost_schedule_rejects_unbounded_basis_points_and_missing_id():
    with pytest.raises(BacktestError, match="10000 bps"):
        CostModel(buy_fee_bps=10_001)
    with pytest.raises(BacktestError, match="schedule_id"):
        CostModel(schedule_id=" ")


def test_annualized_return_and_exposure_match_independent_calculation():
    result = wavy()
    expected = ((result.final_equity / result.initial_cash) ** (252 / (len(result.equity_curve) - 1)) - 1) * 100
    exposures = [point.market_value / point.equity * 100 for point in result.equity_curve]
    assert result.annualized_return_pct == pytest.approx(expected)
    assert result.average_exposure_pct == pytest.approx(mean(exposures))
    assert result.maximum_exposure_pct == pytest.approx(max(exposures))


def test_open_equity_is_net_of_estimated_liquidation_costs_and_exposes_gross_value():
    bars = {A: [bar(1, 100), bar(2, 105)]}
    result = run(
        bars, {d(1): [buy(qty=10, stop=90)]},
        session_calendar=[d(1), d(2)], slippage_bps=100, spread_bps=20,
    )
    point = result.equity_curve[-1]
    assert point.gross_equity == pytest.approx(point.cash + point.market_value)
    assert point.equity == pytest.approx(point.gross_equity - point.estimated_exit_costs)
    assert point.estimated_exit_costs > 0
    assert result.net_unrealized_pnl < point.gross_equity - result.initial_cash


def test_execution_costs_are_reported_separately_from_fees():
    bars = {A: [bar(1, 100), bar(2, 100), bar(3, 110)]}
    result = run(
        bars, {d(1): [buy(qty=10, stop=90)], d(2): [ExitSignal(A)]},
        session_calendar=[d(1), d(2), d(3)], slippage_bps=20, spread_bps=10,
    )
    assert result.execution_costs > 0
    assert result.total_costs == pytest.approx(sum(t.entry_cost + t.exit_cost for t in result.trades))
    assert result.execution_costs == pytest.approx(sum(t.execution_costs for t in result.trades))


def test_buy_entry_is_rejected_at_upper_circuit_locked_open():
    bars = {A: [bar(1, 100), bar(2, 110, h=110, l=110, c=110,
                                lower_circuit=90, upper_circuit=110,
                                open_lock_side="upper", close_lock_side="upper")]}
    result = run(bars, {d(1): [buy()]}, session_calendar=[d(1), d(2)])
    assert result.filled_entry_count == 0
    assert result.rejected_entry_count == 1
    assert result.final_equity == pytest.approx(10_000)


def test_sell_exit_waits_when_open_is_lower_circuit_locked():
    bars = {A: [
        bar(1, 100), bar(2, 100),
        bar(3, 90, h=90, l=90, c=90, lower_circuit=90, upper_circuit=110,
            open_lock_side="lower", close_lock_side="lower"),
        bar(4, 95),
    ]}
    result = run(
        bars, {d(1): [buy()], d(2): [ExitSignal(A, "owner_exit")]},
        session_calendar=[d(1), d(2), d(3), d(4)],
    )
    assert result.filled_exit_count == 1
    assert result.trades[0].exit_date == d(4)
    assert result.trades[0].exit_reason == "owner_exit"


def test_stop_gap_at_lower_circuit_fails_closed_instead_of_fabricating_fill():
    bars = {A: [
        bar(1, 100), bar(2, 100),
        bar(3, 90, h=90, l=90, c=90, lower_circuit=90, upper_circuit=110,
            open_lock_side="lower", close_lock_side="lower"),
    ]}
    with pytest.raises(BacktestError, match="lower circuit locked at open"):
        run(bars, {d(1): [buy(stop=95)]}, session_calendar=[d(1), d(2), d(3)])


def test_daily_bar_rejects_inconsistent_circuit_lock_metadata():
    from vtr_trading_desk.market_data import MarketDataError, validate_daily_bars
    invalid = bar(1, 100, lower_circuit=90, upper_circuit=110, open_lock_side="upper")
    with pytest.raises(MarketDataError, match="upper-locked open"):
        validate_daily_bars([invalid])


def test_holding_period_independent_of_other_series():
    a = [bar(1, 100), bar(2, 100), bar(4, 100)]
    signals = {d(1): [buy()], d(2): [ExitSignal(A)]}
    calendar = [d(1), d(2), d(3), d(4)]
    alone = run({A: a}, signals, session_calendar=calendar)
    mixed = run({A: a, B: [bar(3, 10, name=B)]}, signals, session_calendar=calendar)
    assert alone.trades[0].holding_sessions == mixed.trades[0].holding_sessions


def test_close_signal_never_fills_same_session():
    result = run({A: [bar(1, 100)]}, {d(1): [buy()]}, session_calendar=[d(1)])
    assert result.open_position_count == 0 and result.unfilled_signal_count == 1


def test_target_gap_and_touch_fills():
    gap = run({A: [bar(1, 100), bar(2, 100), bar(3, 120)]},
              {d(1): [buy(stop=90, target=110)]}, session_calendar=[d(1), d(2), d(3)])
    touch = run({A: [bar(1, 100), bar(2, 100, h=110)]},
                {d(1): [buy(stop=90, target=110)]}, session_calendar=[d(1), d(2)])
    assert gap.trades[0].exit_price == 120
    assert touch.trades[0].exit_price == 110


def test_ci_runs_when_source_changes():
    text = (Path(__file__).parents[1] / ".github/workflows/contract-tests.yml").read_text()
    assert text.count('"src/**"') >= 2
