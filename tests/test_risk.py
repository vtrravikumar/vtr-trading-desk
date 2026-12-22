from datetime import date

import pytest

from vtr_trading_desk.risk import (
    APPROVED_LIMITS, OpenRiskPosition, RiskWall, RiskWallError, StrategyFamily,
)

D = date(2026, 1, 5)


def wall(equity=125_000):
    result = RiskWall()
    result.begin_session(D, {family: equity for family in StrategyFamily})
    return result


def decision(risk_wall, *, quantity=10, fill=100, stop=50, entry_cost=10,
             stop_exit_cost=15, equity=125_000, family=StrategyFamily.SWING,
             instrument="NSE:AAA", valuation_valid=True, cost_data_valid=True):
    return risk_wall.evaluate_entry(
        family=family, instrument_id=instrument, quantity=quantity,
        open_price=fill, fill_price=fill, stop_price=stop, entry_cost=entry_cost,
        stop_exit_cost=stop_exit_cost, current_equity=equity,
        session_date=D, valuation_valid=valuation_valid, cost_data_valid=cost_data_valid,
    )


def test_approved_limits_are_fixed_and_swing_positional_capital_is_separate():
    assert APPROVED_LIMITS.family_capital == 125_000
    assert APPROVED_LIMITS.planned_trade_risk == 625
    risk_wall = wall()
    assert risk_wall.snapshot().families[0].current_equity == 125_000
    assert risk_wall.snapshot().families[1].current_equity == 125_000
    with pytest.raises(TypeError):
        RiskWall(APPROVED_LIMITS)


@pytest.mark.parametrize("risk,accepted,code", [
    (624.99, True, "ACCEPTED"),
    (625.00, True, "ACCEPTED"),
    (625.01, False, "TRADE_RISK_LIMIT"),
])
def test_planned_trade_risk_boundary(risk, accepted, code):
    result = decision(wall(), quantity=1, fill=1000, stop=1000 - (risk - 25),
                      entry_cost=10, stop_exit_cost=15)
    assert result.accepted is accepted
    assert result.reason_code == code


def test_aggregate_open_risk_boundary_and_position_registration():
    risk_wall = wall()
    risk_wall.record_entry(StrategyFamily.SWING, OpenRiskPosition("NSE:ONE", 1, 2000, 1500, 1400))
    # Proposed risk is 600; exactly at the aggregate limit is permitted.
    at_boundary = decision(risk_wall, quantity=1, fill=1000, stop=425,
                           entry_cost=10, stop_exit_cost=15)
    assert at_boundary.accepted
    below = decision(risk_wall, quantity=1, fill=1000, stop=426,
                     entry_cost=10, stop_exit_cost=15)
    assert below.accepted and below.aggregate_risk_after_entry == pytest.approx(2499)
    over = decision(risk_wall, quantity=1, fill=1000, stop=424.99,
                    entry_cost=10, stop_exit_cost=15)
    assert not over.accepted and over.reason_code == "AGGREGATE_OPEN_RISK_LIMIT"


@pytest.mark.parametrize("loss,code", [
    (1874.99, "ACCEPTED"), (1875.00, "DAILY_LOSS_LIMIT"), (1875.01, "DAILY_LOSS_LIMIT"),
])
def test_daily_loss_boundary(loss, code):
    risk_wall = wall()
    result = decision(risk_wall, equity=125_000 - loss)
    assert result.reason_code == code


@pytest.mark.parametrize("loss,code", [
    (3749.99, "ACCEPTED"), (3750.00, "WEEKLY_LOSS_LIMIT"), (3750.01, "WEEKLY_LOSS_LIMIT"),
])
def test_weekly_loss_boundary(loss, code):
    risk_wall = wall()
    # Move to Tuesday in the same ISO week without resetting weekly anchor.
    risk_wall.begin_session(date(2026, 1, 6), {
        family: 125_000 - loss for family in StrategyFamily
    })
    result = risk_wall.evaluate_entry(
        family=StrategyFamily.SWING, instrument_id="NSE:AAA", quantity=1,
        open_price=100, fill_price=100, stop_price=50, entry_cost=1, stop_exit_cost=1,
        current_equity=125_000 - loss, session_date=date(2026, 1, 6),
    )
    assert result.reason_code == code


@pytest.mark.parametrize("drawdown,code", [
    (9999.99, "ACCEPTED"), (10_000, "DRAWDOWN_LIMIT"), (10_000.01, "DRAWDOWN_LIMIT"),
])
def test_drawdown_boundary_uses_family_high_water_mark(drawdown, code):
    risk_wall = wall()
    risk_wall.update_equity(StrategyFamily.SWING, D, 200_000)
    result = decision(risk_wall, equity=200_000 - drawdown)
    assert result.reason_code == code


def test_position_notional_boundary():
    risk_wall = wall()
    below = decision(risk_wall, quantity=249, fill=100, stop=98.4,
                     entry_cost=1, stop_exit_cost=1)
    assert below.accepted and below.position_notional == 24_900
    at = decision(risk_wall, quantity=250, fill=100, stop=98.4,
                  entry_cost=10, stop_exit_cost=15)
    assert at.accepted and at.position_notional == 25_000
    above = decision(risk_wall, quantity=251, fill=100, stop=99,
                     entry_cost=1, stop_exit_cost=1)
    assert not above.accepted and above.reason_code == "POSITION_NOTIONAL_LIMIT"


def test_concurrent_position_boundary():
    risk_wall = wall()
    for index in range(5):
        risk_wall.record_entry(StrategyFamily.SWING, OpenRiskPosition(
            f"NSE:{index}", 1, 100, 99, 0,
        ))
    result = decision(risk_wall, instrument="NSE:SIXTH")
    assert not result.accepted and result.reason_code == "CONCURRENT_POSITION_LIMIT"


@pytest.mark.parametrize("open_count,accepted", [(3, True), (4, True), (5, False)])
def test_concurrent_position_limit_below_at_and_above(open_count, accepted):
    risk_wall = wall()
    for index in range(open_count):
        risk_wall.record_entry(StrategyFamily.SWING, OpenRiskPosition(
            f"NSE:EXISTING{index}", 1, 100, 99, 0,
        ))
    assert decision(risk_wall, instrument="NSE:NEW").accepted is accepted


def test_family_state_and_risk_are_isolated():
    risk_wall = wall()
    risk_wall.record_entry(StrategyFamily.SWING, OpenRiskPosition("NSE:AAA", 10, 100, 50, 10))
    swing = decision(risk_wall, family=StrategyFamily.SWING, quantity=10, fill=100, stop=50,
                     entry_cost=10, stop_exit_cost=15)
    positional = decision(risk_wall, family=StrategyFamily.POSITIONAL, quantity=10,
                          fill=100, stop=50, entry_cost=10, stop_exit_cost=15)
    assert swing.aggregate_risk_after_entry == 1_035
    assert positional.aggregate_risk_after_entry == 525


@pytest.mark.parametrize("kwargs,code", [
    ({"stop": None}, "STOP_OR_FILL_INVALID"),
    ({"equity": None}, "EQUITY_OR_VALUATION_INVALID"),
    ({"valuation_valid": False}, "EQUITY_OR_VALUATION_INVALID"),
    ({"cost_data_valid": False}, "COST_DATA_INVALID"),
])
def test_missing_or_invalid_risk_inputs_fail_closed(kwargs, code):
    assert decision(wall(), **kwargs).reason_code == code


def test_exits_remove_risk_even_after_daily_halt():
    risk_wall = wall()
    risk_wall.record_entry(StrategyFamily.SWING, OpenRiskPosition("NSE:AAA", 10, 100, 50, 10))
    assert decision(risk_wall, equity=123_125, instrument="NSE:NEW").reason_code == "DAILY_LOSS_LIMIT"
    risk_wall.record_exit(StrategyFamily.SWING, "NSE:AAA")
    assert risk_wall.snapshot().families[0].open_positions == ()
    assert decision(risk_wall, equity=123_125).reason_code == "DAILY_LOSS_LIMIT"


def test_daily_halt_latches_for_session_and_resets_only_on_next_exchange_session():
    risk_wall = wall()
    risk_wall.update_equity(StrategyFamily.SWING, D, 123_125)
    assert decision(risk_wall, equity=125_000).reason_code == "DAILY_LOSS_LIMIT"
    risk_wall.begin_session(date(2026, 1, 6), {
        family: 125_000 for family in StrategyFamily
    })
    assert risk_wall.evaluate_entry(
        family=StrategyFamily.SWING, instrument_id="NSE:AAA", quantity=1,
        open_price=100, fill_price=100, stop_price=50, entry_cost=0,
        stop_exit_cost=0, current_equity=125_000, session_date=date(2026, 1, 6),
    ).accepted


def test_weekly_halt_latches_until_next_iso_week_and_drawdown_latches_until_review():
    risk_wall = wall()
    tuesday = date(2026, 1, 6)
    risk_wall.begin_session(tuesday, {family: 121_000 for family in StrategyFamily})
    weekly = risk_wall.evaluate_entry(
        family=StrategyFamily.SWING, instrument_id="NSE:AAA", quantity=1,
        open_price=100, fill_price=100, stop_price=50, entry_cost=0,
        stop_exit_cost=0, current_equity=125_000, session_date=tuesday,
    )
    assert weekly.reason_code == "WEEKLY_LOSS_LIMIT"
    next_week = date(2026, 1, 12)
    risk_wall.begin_session(next_week, {family: 121_000 for family in StrategyFamily})
    assert risk_wall.evaluate_entry(
        family=StrategyFamily.SWING, instrument_id="NSE:AAA", quantity=1,
        open_price=100, fill_price=100, stop_price=50, entry_cost=0,
        stop_exit_cost=0, current_equity=121_000, session_date=next_week,
    ).accepted

    risk_wall.update_equity(StrategyFamily.SWING, next_week, 110_000)
    risk_wall.update_equity(StrategyFamily.SWING, next_week, 125_000)
    after_review_boundary = date(2026, 1, 19)
    risk_wall.begin_session(after_review_boundary, {
        family: 125_000 for family in StrategyFamily
    })
    assert risk_wall.evaluate_entry(
        family=StrategyFamily.SWING, instrument_id="NSE:AAA", quantity=1,
        open_price=100, fill_price=100, stop_price=50, entry_cost=0,
        stop_exit_cost=0, current_equity=125_000, session_date=after_review_boundary,
    ).reason_code == "DRAWDOWN_LIMIT"


def test_snapshot_restore_preserves_anchors_peak_positions_and_policy_version():
    risk_wall = wall()
    risk_wall.update_equity(StrategyFamily.SWING, D, 130_000)
    risk_wall.record_entry(StrategyFamily.SWING, OpenRiskPosition("NSE:AAA", 2, 100, 90, 3))
    snapshot = risk_wall.snapshot()
    restored = RiskWall.restore(snapshot)
    assert restored.snapshot() == snapshot
    assert decision(restored, equity=129_000).drawdown == 1_000


def test_snapshot_restore_preserves_halt_latches():
    risk_wall = wall()
    risk_wall.update_equity(StrategyFamily.SWING, D, 123_125)
    restored = RiskWall.restore(risk_wall.snapshot())
    assert decision(restored, equity=125_000).reason_code == "DAILY_LOSS_LIMIT"


def test_snapshot_rejects_incompatible_policy_version():
    snapshot = wall().snapshot()
    with pytest.raises(RiskWallError, match="policy version"):
        RiskWall.restore(type(snapshot)("old-policy", snapshot.families))


def test_snapshot_restore_rejects_missing_or_inconsistent_session_state():
    fresh = RiskWall().snapshot()
    with pytest.raises(RiskWallError, match="active exchange session"):
        RiskWall.restore(fresh)

    active = wall().snapshot()
    family_state = active.families[0]
    inconsistent = type(family_state)(
        family_state.family, family_state.session_date, (2025, 1),
        family_state.session_open_equity, family_state.week_open_equity,
        family_state.current_equity, family_state.peak_equity,
        family_state.open_positions, family_state.daily_halted,
        family_state.weekly_halted, family_state.drawdown_halted,
    )
    with pytest.raises(RiskWallError, match="active exchange session"):
        RiskWall.restore(type(active)(active.policy_version, (inconsistent, active.families[1])))


def test_actual_open_at_stop_is_rejected_even_when_slippage_fill_is_above_stop():
    risk_wall = wall()
    result = risk_wall.evaluate_entry(
        family=StrategyFamily.SWING, instrument_id="NSE:AAA", quantity=1,
        open_price=100, fill_price=101, stop_price=100,
        entry_cost=1, stop_exit_cost=1, current_equity=125_000, session_date=D,
    )
    assert result.reason_code == "STOP_OR_FILL_INVALID"
