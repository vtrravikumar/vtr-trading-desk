"""Shared deterministic paper/backtest Risk Wall policy and state contract."""
from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import date
from enum import Enum
from fractions import Fraction
from math import isfinite


class RiskWallError(ValueError):
    """Invalid or incompatible Risk Wall state/input."""


class StrategyFamily(str, Enum):
    SWING = "swing"
    POSITIONAL = "positional"


@dataclass(frozen=True)
class RiskLimits:
    family_capital: float = 125_000.0
    planned_trade_risk: float = 625.0
    aggregate_open_risk: float = 2_500.0
    daily_loss: float = 1_875.0
    weekly_loss: float = 3_750.0
    peak_drawdown: float = 10_000.0
    max_position_notional: float = 25_000.0
    max_positions: int = 5


APPROVED_LIMITS = RiskLimits()
POLICY_VERSION = "vtr-risk-wall-r5-v1"


@dataclass(frozen=True)
class OpenRiskPosition:
    instrument_id: str
    quantity: int
    entry_price: float
    stop_price: float
    estimated_stop_exit_cost: float
    entry_cost: float = 0.0

    @property
    def risk_to_stop(self) -> float:
        return (max(self.entry_price - self.stop_price, 0.0) * self.quantity
                + self.entry_cost + self.estimated_stop_exit_cost)


@dataclass(frozen=True)
class FamilyRiskSnapshot:
    family: StrategyFamily
    session_date: date | None
    week_key: tuple[int, int] | None
    session_open_equity: float
    week_open_equity: float
    current_equity: float
    peak_equity: float
    open_positions: tuple[OpenRiskPosition, ...]
    daily_halted: bool = False
    weekly_halted: bool = False
    drawdown_halted: bool = False


@dataclass(frozen=True)
class RiskWallSnapshot:
    policy_version: str
    families: tuple[FamilyRiskSnapshot, ...]


@dataclass(frozen=True)
class RiskDecision:
    family: StrategyFamily
    instrument_id: str
    session_date: date
    accepted: bool
    reason_code: str
    planned_risk: float | None
    aggregate_risk_after_entry: float | None
    position_notional: float | None
    daily_loss: float | None
    weekly_loss: float | None
    drawdown: float | None
    state: FamilyRiskSnapshot


@dataclass
class _FamilyState:
    session_date: date | None
    week_key: tuple[int, int] | None
    session_open_equity: float
    week_open_equity: float
    current_equity: float
    peak_equity: float
    open_positions: dict[str, OpenRiskPosition]
    daily_halted: bool = False
    weekly_halted: bool = False
    drawdown_halted: bool = False

    def snapshot(self, family: StrategyFamily) -> FamilyRiskSnapshot:
        return FamilyRiskSnapshot(
            family, self.session_date, self.week_key, self.session_open_equity,
            self.week_open_equity, self.current_equity, self.peak_equity,
            tuple(self.open_positions[key] for key in sorted(self.open_positions)),
            self.daily_halted, self.weekly_halted, self.drawdown_halted,
        )


class RiskWall:
    """One reusable fixed-policy component. Approved limits cannot be supplied by callers."""

    def __init__(self) -> None:
        capital = APPROVED_LIMITS.family_capital
        self._states = {
            family: _FamilyState(None, None, capital, capital, capital, capital, {})
            for family in StrategyFamily
        }

    @classmethod
    def restore(cls, snapshot: RiskWallSnapshot) -> "RiskWall":
        if not isinstance(snapshot, RiskWallSnapshot) or snapshot.policy_version != POLICY_VERSION:
            raise RiskWallError("risk snapshot policy version is missing or incompatible")
        if {item.family for item in snapshot.families} != set(StrategyFamily) or len(snapshot.families) != 2:
            raise RiskWallError("risk snapshot must contain exactly Swing and Positional states")
        wall = cls()
        for item in snapshot.families:
            if (type(item.session_date) is not date or item.week_key != (
                    item.session_date.isocalendar().year,
                    item.session_date.isocalendar().week,
            )):
                raise RiskWallError("risk snapshot must contain a valid active exchange session")
            numbers = (item.session_open_equity, item.week_open_equity, item.current_equity, item.peak_equity)
            if not all(isfinite(value) and value > 0 for value in numbers):
                raise RiskWallError("risk snapshot contains invalid equity state")
            if item.peak_equity < item.current_equity:
                raise RiskWallError("risk snapshot peak equity is below current equity")
            if any(type(flag) is not bool for flag in
                   (item.daily_halted, item.weekly_halted, item.drawdown_halted)):
                raise RiskWallError("risk snapshot contains invalid halt state")
            positions = {}
            for position in item.open_positions:
                if (not position.instrument_id or position.instrument_id in positions
                        or isinstance(position.quantity, bool) or not isinstance(position.quantity, int)
                        or position.quantity <= 0
                        or not all(isfinite(value) and value > 0 for value in
                                   (position.entry_price, position.stop_price))
                        or position.stop_price >= position.entry_price
                        or not isfinite(position.estimated_stop_exit_cost)
                        or position.estimated_stop_exit_cost < 0
                        or not isfinite(position.entry_cost) or position.entry_cost < 0):
                    raise RiskWallError("risk snapshot contains invalid open-position state")
                positions[position.instrument_id] = position
            wall._states[item.family] = _FamilyState(
                item.session_date, item.week_key, item.session_open_equity,
                item.week_open_equity, item.current_equity, item.peak_equity, positions,
                item.daily_halted, item.weekly_halted, item.drawdown_halted,
            )
        return wall

    def snapshot(self) -> RiskWallSnapshot:
        return RiskWallSnapshot(
            POLICY_VERSION,
            tuple(self._states[family].snapshot(family) for family in StrategyFamily),
        )

    def begin_session(self, session_date: date, equities: dict[StrategyFamily, float]) -> None:
        if type(session_date) is not date or set(equities) != set(StrategyFamily):
            raise RiskWallError("session date and both family equity valuations are required")
        week_key = (session_date.isocalendar().year, session_date.isocalendar().week)
        for family in StrategyFamily:
            equity = equities[family]
            if not isfinite(equity) or equity <= 0:
                raise RiskWallError(f"valid equity valuation is required for {family.value}")
            state = self._states[family]
            if state.session_date != session_date:
                state.session_open_equity = equity
                state.daily_halted = False
            if state.week_key != week_key:
                state.week_open_equity = equity
                state.weekly_halted = False
            state.session_date = session_date
            state.week_key = week_key
            state.current_equity = equity
            state.peak_equity = max(state.peak_equity, equity)
            self._refresh_halts(state)

    def update_equity(self, family: StrategyFamily, session_date: date, equity: float) -> None:
        state = self._states[family]
        if state.session_date != session_date or not isfinite(equity) or equity <= 0:
            raise RiskWallError("valid current-session family equity is required")
        state.current_equity = equity
        state.peak_equity = max(state.peak_equity, equity)
        self._refresh_halts(state)

    @staticmethod
    def _refresh_halts(state: _FamilyState) -> None:
        state.daily_halted = state.daily_halted or (
            state.session_open_equity - state.current_equity >= APPROVED_LIMITS.daily_loss
        )
        state.weekly_halted = state.weekly_halted or (
            state.week_open_equity - state.current_equity >= APPROVED_LIMITS.weekly_loss
        )
        state.drawdown_halted = state.drawdown_halted or (
            state.peak_equity - state.current_equity >= APPROVED_LIMITS.peak_drawdown
        )

    def evaluate_entry(
        self, *, family: StrategyFamily, instrument_id: str, quantity: int,
        open_price: float | None, fill_price: float | None, stop_price: float | None, entry_cost: float | None,
        stop_exit_cost: float | None, current_equity: float | None,
        session_date: date, valuation_valid: bool = True, cost_data_valid: bool = True,
        instrument_already_open: bool = False,
    ) -> RiskDecision:
        if not isinstance(family, StrategyFamily):
            raise RiskWallError("valid strategy family is required for risk decision")
        state = self._states[family]
        planned = aggregate_after = notional = daily = weekly = drawdown = None
        reason = "ACCEPTED"
        if type(session_date) is not date or state.session_date != session_date:
            reason = "SESSION_STATE_MISSING"
        elif not valuation_valid or current_equity is None or not isfinite(current_equity) or current_equity <= 0:
            reason = "EQUITY_OR_VALUATION_INVALID"
        elif not cost_data_valid or entry_cost is None or stop_exit_cost is None \
                or not isfinite(entry_cost) or not isfinite(stop_exit_cost) or entry_cost < 0 or stop_exit_cost < 0:
            reason = "COST_DATA_INVALID"
        elif not instrument_id or isinstance(quantity, bool) or not isinstance(quantity, int) or quantity <= 0:
            reason = "ENTRY_DATA_INVALID"
        elif (open_price is None or fill_price is None or stop_price is None
              or not all(isfinite(value) for value in (open_price, fill_price, stop_price))
              or open_price <= 0 or fill_price <= 0 or stop_price <= 0
              or open_price <= stop_price or stop_price >= fill_price):
            reason = "STOP_OR_FILL_INVALID"
        else:
            state.current_equity = current_equity
            state.peak_equity = max(state.peak_equity, current_equity)
            notional = quantity * fill_price
            planned = (fill_price - stop_price) * quantity + entry_cost + stop_exit_cost
            aggregate = sum(position.risk_to_stop for position in state.open_positions.values())
            aggregate_after = aggregate + planned
            daily = max(state.session_open_equity - current_equity, 0.0)
            weekly = max(state.week_open_equity - current_equity, 0.0)
            drawdown = max(state.peak_equity - current_equity, 0.0)
            self._refresh_halts(state)
            limits = APPROVED_LIMITS
            if instrument_id in state.open_positions or instrument_already_open:
                reason = "INSTRUMENT_ALREADY_OPEN"
            elif planned > limits.planned_trade_risk:
                reason = "TRADE_RISK_LIMIT"
            elif aggregate_after > limits.aggregate_open_risk:
                reason = "AGGREGATE_OPEN_RISK_LIMIT"
            elif state.daily_halted:
                reason = "DAILY_LOSS_LIMIT"
            elif state.weekly_halted:
                reason = "WEEKLY_LOSS_LIMIT"
            elif state.drawdown_halted:
                reason = "DRAWDOWN_LIMIT"
            elif notional > limits.max_position_notional:
                reason = "POSITION_NOTIONAL_LIMIT"
            elif len(state.open_positions) >= limits.max_positions:
                reason = "CONCURRENT_POSITION_LIMIT"
        return RiskDecision(
            family, instrument_id, session_date, reason == "ACCEPTED", reason,
            planned, aggregate_after, notional, daily, weekly, drawdown,
            state.snapshot(family),
        )

    def record_entry(self, family: StrategyFamily, position: OpenRiskPosition) -> None:
        if not isinstance(family, StrategyFamily):
            raise RiskWallError("valid strategy family is required")
        if (not isinstance(position, OpenRiskPosition) or not position.instrument_id
                or isinstance(position.quantity, bool) or not isinstance(position.quantity, int)
                or position.quantity <= 0
                or not all(isfinite(value) and value > 0 for value in
                           (position.entry_price, position.stop_price))
                or position.stop_price >= position.entry_price
                or not isfinite(position.estimated_stop_exit_cost)
                or position.estimated_stop_exit_cost < 0
                or not isfinite(position.entry_cost) or position.entry_cost < 0):
            raise RiskWallError("invalid open-position risk data")
        state = self._states[family]
        if position.instrument_id in state.open_positions:
            raise RiskWallError("family already has an open position in this instrument")
        state.open_positions[position.instrument_id] = position

    def record_exit(self, family: StrategyFamily, instrument_id: str) -> None:
        if not isinstance(family, StrategyFamily):
            raise RiskWallError("valid strategy family is required")
        self._states[family].open_positions.pop(instrument_id, None)

    def transform_position(self, family: StrategyFamily, instrument_id: str, ratio: Fraction) -> None:
        if (not isinstance(family, StrategyFamily) or not isinstance(ratio, Fraction) or ratio <= 0):
            raise RiskWallError("valid family and exact positive action ratio are required")
        state = self._states[family]
        position = state.open_positions.get(instrument_id)
        if position is not None:
            transformed = Fraction(position.quantity) * ratio
            if transformed.denominator != 1:
                raise RiskWallError("corporate action creates fractional Risk Wall position quantity")
            state.open_positions[instrument_id] = replace(
                position, quantity=transformed.numerator, entry_price=position.entry_price / float(ratio),
                stop_price=position.stop_price / float(ratio),
            )

