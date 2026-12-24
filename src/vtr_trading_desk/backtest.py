"""Deterministic long-only daily-bar backtesting primitives.

Signals formed after a session close are executed no earlier than the next
exchange session open. Callers must provide an explicit ordered exchange
calendar; instrument observations never define the exchange schedule. This
module is a research simulator, not an order router.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from enum import Enum
from fractions import Fraction
from math import isfinite, sqrt
from statistics import mean, stdev
from typing import Mapping, Sequence

from .market_data import DailyBar, MarketDataError, validate_daily_bars
from .risk import (
    APPROVED_LIMITS, OpenRiskPosition, RiskDecision, RiskWall, RiskWallSnapshot,
    StrategyFamily,
)


class BacktestError(ValueError):
    """Invalid backtest inputs or unsupported simulation state."""


@dataclass(frozen=True)
class CostModel:
    brokerage_bps: float = 0.0
    statutory_bps: float = 0.0
    slippage_bps: float = 0.0
    spread_bps: float = 0.0
    buy_fee_bps: float | None = None
    sell_fee_bps: float | None = None
    buy_fixed_fee: float = 0.0
    sell_fixed_fee: float = 0.0
    schedule_id: str = "custom-unspecified-v1"

    def __post_init__(self) -> None:
        for name in ("brokerage_bps", "statutory_bps", "slippage_bps", "spread_bps",
                     "buy_fixed_fee", "sell_fixed_fee"):
            value = getattr(self, name)
            if not isfinite(value) or value < 0:
                raise BacktestError(f"{name} must be finite and non-negative")
        for name in ("buy_fee_bps", "sell_fee_bps"):
            value = getattr(self, name)
            if value is not None and (not isfinite(value) or value < 0):
                raise BacktestError(f"{name} must be finite and non-negative")
        if max(self.brokerage_bps, self.statutory_bps, self.slippage_bps, self.spread_bps,
               self.buy_fee_bps or 0.0, self.sell_fee_bps or 0.0) > 10_000:
            raise BacktestError("basis-point cost inputs cannot exceed 10000 bps")
        if not isinstance(self.schedule_id, str) or not self.schedule_id.strip():
            raise BacktestError("schedule_id must identify the caller-supplied cost schedule")

    @property
    def fee_rate(self) -> float:
        return (self.brokerage_bps + self.statutory_bps) / 10_000

    def fee_rate_for(self, side: str) -> float:
        if side == "buy":
            return (self.buy_fee_bps / 10_000 if self.buy_fee_bps is not None else self.fee_rate)
        if side == "sell":
            return (self.sell_fee_bps / 10_000 if self.sell_fee_bps is not None else self.fee_rate)
        raise BacktestError("cost side must be buy or sell")

    def fixed_fee_for(self, side: str) -> float:
        if side == "buy":
            return self.buy_fixed_fee
        if side == "sell":
            return self.sell_fixed_fee
        raise BacktestError("cost side must be buy or sell")

    @property
    def execution_rate(self) -> float:
        return (self.slippage_bps + self.spread_bps / 2) / 10_000


@dataclass(frozen=True)
class EntrySignal:
    instrument_id: str
    quantity: int
    stop_price: float
    target_price: float | None = None
    family: StrategyFamily = StrategyFamily.SWING


@dataclass(frozen=True)
class ExitSignal:
    instrument_id: str
    reason: str = "signal"


class PriceAdjustmentStatus(str, Enum):
    RAW = "raw"
    ADJUSTED = "adjusted"


class CorporateActionType(str, Enum):
    SPLIT = "split"
    BONUS = "bonus"
    REVERSE_SPLIT = "reverse_split"
    CASH_DIVIDEND = "cash_dividend"


class OHLCField(str, Enum):
    OPEN = "open"
    HIGH = "high"
    LOW = "low"
    CLOSE = "close"


@dataclass(frozen=True)
class CorporateAction:
    """Dated corporate action; share_ratio is new shares per old share."""

    action_id: str
    instrument_id: str
    action_type: CorporateActionType
    effective_date: date
    sequence: int
    source: str
    share_ratio: Fraction | None = None
    cash_per_share: float | None = None

    def __post_init__(self) -> None:
        if (not isinstance(self.action_id, str) or not self.action_id.strip()
                or not isinstance(self.instrument_id, str) or not self.instrument_id.strip()
                or not isinstance(self.source, str) or not self.source.strip()):
            raise BacktestError("corporate action requires action_id, instrument_id and source provenance")
        if not isinstance(self.action_type, CorporateActionType):
            raise BacktestError(f"unsupported corporate action type: {self.action_type}")
        if type(self.effective_date) is not date:
            raise BacktestError("corporate action effective_date must be a date")
        if isinstance(self.sequence, bool) or not isinstance(self.sequence, int) or self.sequence < 0:
            raise BacktestError("corporate action sequence must be a non-negative integer")
        if self.action_type in (CorporateActionType.SPLIT, CorporateActionType.BONUS,
                                CorporateActionType.REVERSE_SPLIT):
            if not isinstance(self.share_ratio, Fraction) or self.share_ratio <= 0 or self.cash_per_share is not None:
                raise BacktestError("share actions require a positive exact share_ratio and no cash_per_share")
            if self.action_type == CorporateActionType.REVERSE_SPLIT and self.share_ratio >= 1:
                raise BacktestError("reverse split share_ratio must be below one")
            if self.action_type in (CorporateActionType.SPLIT, CorporateActionType.BONUS) and self.share_ratio <= 1:
                raise BacktestError("split and bonus share_ratio must exceed one")
        elif self.action_type == CorporateActionType.CASH_DIVIDEND:
            if self.share_ratio is not None or self.cash_per_share is None or not isfinite(self.cash_per_share) or self.cash_per_share <= 0:
                raise BacktestError("cash dividend requires positive cash_per_share and no share_ratio")
        else:
            raise BacktestError(f"unsupported corporate action type: {self.action_type}")


@dataclass(frozen=True)
class CorporateActionSeries:
    """Explicit adjustment and complete event-history declaration for one series."""

    status: PriceAdjustmentStatus
    adjusted_action_types: frozenset[CorporateActionType]
    adjusted_price_fields: frozenset[OHLCField]
    action_history_complete: bool
    actions: tuple[CorporateAction, ...] = ()

    def __post_init__(self) -> None:
        if not isinstance(self.status, PriceAdjustmentStatus):
            raise BacktestError("corporate-action adjustment status must be explicitly raw or adjusted")
        if type(self.action_history_complete) is not bool or not self.action_history_complete:
            raise BacktestError("corporate-action event history must be explicitly complete")
        if not isinstance(self.adjusted_action_types, frozenset) or any(
            not isinstance(item, CorporateActionType) for item in self.adjusted_action_types
        ):
            raise BacktestError("adjusted_action_types must explicitly list supported action types")
        if not isinstance(self.adjusted_price_fields, frozenset) or any(
            not isinstance(item, OHLCField) for item in self.adjusted_price_fields
        ):
            raise BacktestError("adjusted_price_fields must explicitly list OHLC fields")
        if self.status == PriceAdjustmentStatus.RAW:
            if self.adjusted_action_types or self.adjusted_price_fields:
                raise BacktestError("raw price series cannot declare adjusted action types or fields")
        elif self.adjusted_price_fields != frozenset(OHLCField):
            raise BacktestError("adjusted series must declare adjustment across open, high, low and close")
        if not isinstance(self.actions, tuple) or any(not isinstance(action, CorporateAction) for action in self.actions):
            raise BacktestError("actions must be a tuple of validated CorporateAction records")


@dataclass(frozen=True)
class CorporateActionRecord:
    action_id: str
    instrument_id: str
    action_type: CorporateActionType
    effective_date: date
    share_ratio: Fraction | None
    cash_per_share: float | None
    source: str
    outcome: str


@dataclass(frozen=True)
class BacktestConfig:
    initial_cash: float
    max_position_notional: float
    costs: CostModel = CostModel()
    max_mark_age_sessions: int = 1
    max_participation_rate: float | None = None
    family_cash_allocations: Mapping[StrategyFamily, float] | None = None

    def __post_init__(self) -> None:
        if not isfinite(self.initial_cash) or self.initial_cash <= 0:
            raise BacktestError("initial_cash must be finite and positive")
        if (not isfinite(self.max_position_notional)
                or self.max_position_notional <= 0
                or self.max_position_notional > self.initial_cash):
            raise BacktestError("max_position_notional must be positive and no greater than initial_cash")
        if (self.max_participation_rate is not None and (
                not isfinite(self.max_participation_rate)
                or self.max_participation_rate <= 0
                or self.max_participation_rate > 1
        )):
            raise BacktestError("max_participation_rate must be greater than zero and no greater than one")
        if self.family_cash_allocations is not None:
            if not isinstance(self.family_cash_allocations, Mapping):
                raise BacktestError("family_cash_allocations must be a mapping")
            if set(self.family_cash_allocations) != set(StrategyFamily):
                raise BacktestError("family_cash_allocations must specify Swing and Positional exactly")
            values = tuple(self.family_cash_allocations[family] for family in StrategyFamily)
            if any(isinstance(value, bool) or not isinstance(value, (int, float))
                   or not isfinite(value) or value < 0 for value in values):
                raise BacktestError("family cash allocations must be finite and non-negative")
            if abs(sum(values) - self.initial_cash) > max(1e-8, self.initial_cash * 1e-9):
                raise BacktestError("family cash allocations must sum to initial_cash")
        if (isinstance(self.max_mark_age_sessions, bool)
                or not isinstance(self.max_mark_age_sessions, int)
                or self.max_mark_age_sessions < 0):
            raise BacktestError("max_mark_age_sessions must be a non-negative integer")


@dataclass(frozen=True)
class Trade:
    instrument_id: str
    entry_date: date
    exit_date: date
    quantity: int
    entry_price: float
    exit_price: float
    entry_cost: float
    exit_cost: float
    gross_pnl: float
    net_pnl: float
    execution_costs: float
    exit_reason: str
    holding_sessions: int


@dataclass(frozen=True)
class EquityPoint:
    session_date: date
    cash: float
    market_value: float
    equity: float
    mark_ages: tuple[tuple[str, date, int], ...] = ()
    net_unrealized_pnl: float = 0.0
    estimated_exit_costs: float = 0.0
    gross_equity: float = 0.0
    family_cash_balances: tuple[tuple[StrategyFamily, float], ...] = ()


@dataclass(frozen=True)
class BacktestResult:
    initial_cash: float
    final_equity: float
    net_return_pct: float
    max_drawdown_pct: float
    trades: tuple[Trade, ...]
    equity_curve: tuple[EquityPoint, ...]
    total_costs: float
    gross_realized_pnl: float
    net_realized_pnl: float
    win_rate_pct: float
    profit_factor: float | None
    average_win: float
    average_loss: float
    average_holding_sessions: float
    turnover_ratio: float
    annualized_volatility_pct: float
    sharpe_ratio: float | None
    sortino_ratio: float | None
    open_position_count: int
    unfilled_signal_count: int
    rejected_entry_count: int
    filled_entry_count: int
    filled_exit_count: int
    expired_entry_count: int
    cancelled_signal_count: int
    pending_exit_count: int
    pending_exit_instrument_ids: tuple[str, ...]
    corporate_action_records: tuple[CorporateActionRecord, ...] = ()
    risk_decisions: tuple[RiskDecision, ...] = ()
    risk_state_snapshot: RiskWallSnapshot | None = None
    net_unrealized_pnl: float = 0.0
    estimated_exit_costs: float = 0.0
    expectancy: float = 0.0
    annualized_return_pct: float = 0.0
    average_exposure_pct: float = 0.0
    maximum_exposure_pct: float = 0.0
    execution_costs: float = 0.0
    family_cash_balances: tuple[tuple[StrategyFamily, float], ...] = ()


@dataclass
class _Position:
    instrument_id: str
    quantity: int
    entry_date: date
    entry_session_index: int
    entry_price: float
    entry_cost: float
    entry_execution_cost: float
    stop_price: float
    target_price: float | None
    family: StrategyFamily


def _validate_signal(signal: EntrySignal) -> None:
    if not signal.instrument_id:
        raise BacktestError("entry signal requires instrument_id")
    if isinstance(signal.quantity, bool) or not isinstance(signal.quantity, int) or signal.quantity <= 0:
        raise BacktestError("entry quantity must be a positive integer")
    if not isinstance(signal.family, StrategyFamily):
        raise BacktestError("entry signal requires a valid strategy family")
    if not isinstance(signal.stop_price, (int, float)) or not isfinite(signal.stop_price) or signal.stop_price <= 0:
        raise BacktestError("entry stop_price must be finite and positive")
    if signal.target_price is not None and (
        not isinstance(signal.target_price, (int, float)) or not isfinite(signal.target_price)
        or signal.target_price <= signal.stop_price
    ):
        raise BacktestError("target_price must be finite and above stop_price")


def _ratio(numerator: float, denominator: float) -> float | None:
    return numerator / denominator if denominator > 0 else None


def run_backtest(
    bars: Mapping[str, Sequence[DailyBar]],
    signals: Mapping[date, Sequence[EntrySignal | ExitSignal]],
    config: BacktestConfig,
    *,
    session_calendar: Sequence[date] | None = None,
    corporate_actions: Mapping[str, CorporateActionSeries] | None = None,
) -> BacktestResult:
    """Run a reproducible long-only daily-bar simulation.

    Signals keyed to date D are observed after D's close. Entries are eligible
    only at the next exchange session open and expire if their instrument has
    no bar then. Exits remain pending until the next available instrument bar.
    Entry/exit market fills occur at the eligible bar open with adverse
    slippage and half-spread. Stops/targets
    are checked against the daily range; if both are touched, stop wins.
    Open gaps through a stop/target fill at the open (then costs are applied).
    Entries are rejected, not partially filled, if cash or notional is insufficient.
    Open positions may be marked for at most ``config.max_mark_age_sessions``
    exchange sessions after their last valid bar (default: one). An older mark
    fails the run before that session's orders or equity are processed.
    """
    if not bars:
        raise BacktestError("at least one instrument series is required")
    if corporate_actions is None:
        raise BacktestError("explicit corporate_actions adjustment status is required for every instrument")
    if set(corporate_actions) != set(bars):
        raise BacktestError("corporate_actions must declare adjustment status for exactly the supplied instruments")
    if session_calendar is None:
        raise BacktestError("an explicit session_calendar is required")
    calendar = list(session_calendar)
    if not calendar:
        raise BacktestError("session_calendar must contain at least one session")
    if any(type(day) is not date for day in calendar):
        raise BacktestError("session_calendar values must be dates")
    if calendar != sorted(calendar) or len(calendar) != len(set(calendar)):
        raise BacktestError("session_calendar must be strictly ordered and unique")
    calendar_set = set(calendar)
    normalized: dict[str, list[DailyBar]] = {}
    for instrument_id, series in bars.items():
        if not instrument_id:
            raise BacktestError("instrument key cannot be empty")
        try:
            rows = validate_daily_bars(series, instrument_id)
        except MarketDataError as exc:
            raise BacktestError(str(exc)) from exc
        if any(bar.session_date not in calendar_set for bar in rows):
            raise BacktestError(f"bars for {instrument_id} contain a date outside session_calendar")
        normalized[instrument_id] = rows

    all_dates = calendar
    by_instrument_date = {
        instrument: {bar.session_date: bar for bar in rows}
        for instrument, rows in normalized.items()
    }
    actions_by_date: dict[date, list[CorporateAction]] = {}
    seen_action_ids: set[tuple[str, str]] = set()
    seen_sequences: set[tuple[str, date, int]] = set()
    for instrument, declaration in corporate_actions.items():
        if not isinstance(declaration, CorporateActionSeries):
            raise BacktestError(f"ambiguous corporate-action adjustment status for {instrument}")
        for action in declaration.actions:
            if action.instrument_id != instrument:
                raise BacktestError(f"corporate action {action.action_id} instrument does not match {instrument}")
            if action.effective_date not in calendar_set:
                raise BacktestError(f"corporate action {action.action_id} date is outside session_calendar")
            identity = (instrument, action.action_id)
            sequence_key = (instrument, action.effective_date, action.sequence)
            if identity in seen_action_ids:
                raise BacktestError(f"duplicate corporate action id: {action.action_id}")
            if sequence_key in seen_sequences:
                raise BacktestError(f"duplicate corporate action sequence on {action.effective_date}: {action.sequence}")
            if action.action_type in declaration.adjusted_action_types:
                outcome = "already_in_adjusted_ohlc"
            else:
                outcome = "applied_from_event"
            seen_action_ids.add(identity)
            seen_sequences.add(sequence_key)
            actions_by_date.setdefault(action.effective_date, []).append(action)
    for day_actions in actions_by_date.values():
        day_actions.sort(key=lambda item: (item.instrument_id, item.sequence, item.action_id))
    for day, day_signals in signals.items():
        if day not in calendar_set:
            raise BacktestError(f"signal date {day} is not in session_calendar")
        for signal in day_signals:
            if signal.instrument_id not in normalized:
                raise BacktestError(f"signal instrument not found: {signal.instrument_id}")
            if isinstance(signal, EntrySignal):
                _validate_signal(signal)
            elif not isinstance(signal, ExitSignal):
                raise BacktestError("unsupported signal type")

    allocations = config.family_cash_allocations or {
        family: config.initial_cash / len(StrategyFamily) for family in StrategyFamily
    }
    cash_by_family = {family: float(allocations[family]) for family in StrategyFamily}
    positions: dict[str, _Position] = {}
    # Values are queued signal and the first calendar index at which it can execute.
    pending: dict[str, tuple[EntrySignal | ExitSignal, int]] = {}
    completed: list[Trade] = []
    curve: list[EquityPoint] = []
    total_costs = 0.0
    total_execution_costs = 0.0
    traded_notional = 0.0
    family_realized_pnl = {family: 0.0 for family in StrategyFamily}
    family_dividends = {family: 0.0 for family in StrategyFamily}
    risk_wall = RiskWall()
    risk_decisions: list[RiskDecision] = []
    rejected_entry_count = 0
    filled_entry_count = 0
    filled_exit_count = 0
    expired_entry_count = 0
    cancelled_signal_count = 0
    corporate_action_records: list[CorporateActionRecord] = []
    last_close: dict[str, float] = {}
    last_price_date: dict[str, date] = {}
    last_price_session_index: dict[str, int] = {}
    session_index = {day: i for i, day in enumerate(all_dates)}
    cost = config.costs

    def family_equity(family: StrategyFamily, marks: Mapping[str, float] | None = None) -> float:
        equity = APPROVED_LIMITS.family_capital + family_realized_pnl[family] + family_dividends[family]
        for instrument, position in positions.items():
            if position.family != family:
                continue
            mark = (marks or {}).get(instrument, last_close.get(instrument, position.entry_price))
            if not isfinite(mark) or mark <= 0:
                raise BacktestError(f"missing or invalid family valuation for {instrument}")
            exit_fill = mark * (1 - cost.execution_rate)
            exit_cost = exit_fill * position.quantity * cost.fee_rate_for("sell") + cost.fixed_fee_for("sell")
            unrealized = ((mark - position.entry_price) * position.quantity
                          - position.entry_cost
                          - (mark - exit_fill) * position.quantity
                          - exit_cost)
            equity += unrealized
        if not isfinite(equity) or equity <= 0:
            raise BacktestError(f"invalid family equity for {family.value}")
        return equity

    def fill_price(reference: float, side: str) -> float:
        factor = cost.execution_rate
        return reference * (1 + factor if side == "buy" else 1 - factor)

    def close_position(instrument: str, day: date, reference: float, reason: str) -> None:
        nonlocal total_costs, total_execution_costs, traded_notional, filled_exit_count
        pos = positions.pop(instrument)
        price = fill_price(reference, "sell")
        gross = (price - pos.entry_price) * pos.quantity
        exit_execution_cost = abs(reference - price) * pos.quantity
        total_execution_costs += exit_execution_cost
        exit_cost = price * pos.quantity * cost.fee_rate_for("sell") + cost.fixed_fee_for("sell")
        proceeds = price * pos.quantity - exit_cost
        cash_by_family[pos.family] += proceeds
        total_costs += exit_cost
        traded_notional += price * pos.quantity
        completed.append(Trade(
            instrument, pos.entry_date, day, pos.quantity, pos.entry_price, price,
            pos.entry_cost, exit_cost, gross, gross - pos.entry_cost - exit_cost,
            pos.entry_execution_cost + exit_execution_cost,
            reason, session_index[day] - pos.entry_session_index,
        ))
        family_realized_pnl[pos.family] += gross - pos.entry_cost - exit_cost
        risk_wall.record_exit(pos.family, instrument)
        filled_exit_count += 1

    for day in all_dates:
        todays = {instrument: mapping[day] for instrument, mapping in by_instrument_date.items() if day in mapping}
        risk_wall.begin_session(day, {family: family_equity(family) for family in StrategyFamily})

        # Actions take effect before the ex-date open. Sequence explicitly
        # defines same-day action ordering, including dividend entitlement.
        for action in actions_by_date.get(day, ()):
            declaration = corporate_actions[action.instrument_id]
            already_adjusted = action.action_type in declaration.adjusted_action_types
            outcome = "already_in_adjusted_ohlc"
            if not already_adjusted:
                outcome = "applied_from_event"
                if action.action_type == CorporateActionType.CASH_DIVIDEND:
                    position = positions.get(action.instrument_id)
                    if position is not None:
                        dividend = position.quantity * action.cash_per_share
                        cash_by_family[position.family] += dividend
                        family_dividends[position.family] += dividend
                else:
                    ratio = action.share_ratio
                    position = positions.get(action.instrument_id)
                    if position is not None:
                        transformed = Fraction(position.quantity) * ratio
                        if transformed.denominator != 1:
                            raise BacktestError(
                                f"corporate action {action.action_id} creates fractional entitlement "
                                f"for {action.instrument_id}; cash-in-lieu is unsupported"
                            )
                        position.quantity = transformed.numerator
                        position.entry_price /= float(ratio)
                        position.stop_price /= float(ratio)
                        if position.target_price is not None:
                            position.target_price /= float(ratio)
                        risk_wall.transform_position(position.family, action.instrument_id, ratio)
                    if action.instrument_id in last_close:
                        last_close[action.instrument_id] /= float(ratio)
                    pending_order = pending.get(action.instrument_id)
                    if pending_order and isinstance(pending_order[0], EntrySignal):
                        signal, due_index = pending_order
                        transformed = Fraction(signal.quantity) * ratio
                        if transformed.denominator != 1:
                            raise BacktestError(
                                f"corporate action {action.action_id} creates fractional entitlement "
                                f"for pending entry {action.instrument_id}; cash-in-lieu is unsupported"
                            )
                        pending[action.instrument_id] = (EntrySignal(
                            signal.instrument_id, transformed.numerator,
                            signal.stop_price / float(ratio),
                            signal.target_price / float(ratio) if signal.target_price is not None else None,
                            signal.family,
                        ), due_index)
            corporate_action_records.append(CorporateActionRecord(
                action.action_id, action.instrument_id, action.action_type, action.effective_date,
                action.share_ratio, action.cash_per_share, action.source, outcome,
            ))

        # Fail before processing any orders or adding this session to the
        # equity curve. This prevents an over-age mark from influencing new
        # entries, returns, volatility, drawdown or final equity.
        for instrument in sorted(positions):
            if instrument in todays:
                # This session supplies a valid observation, so a gap up
                # to this open cannot breach the mark-age policy.
                continue
            age = session_index[day] - last_price_session_index[instrument]
            if age > config.max_mark_age_sessions:
                raise BacktestError(
                    f"stale mark for {instrument}: last valid price date "
                    f"{last_price_date[instrument]}, mark age {age} exchange sessions "
                    f"exceeds maximum {config.max_mark_age_sessions}"
                )

        # Execute due entries on precisely the next exchange session. Exits
        # remain pending through sessions without an instrument bar.
        due_pending = sorted(
            pending,
            key=lambda name: (0 if isinstance(pending[name][0], ExitSignal) else 1, name),
        )
        for instrument in due_pending:
            signal, eligible_index = pending[instrument]
            if session_index[day] < eligible_index:
                continue
            bar = todays.get(instrument)
            if isinstance(signal, ExitSignal):
                if bar is None:
                    continue
                if bar.open_lock_side == "lower":
                    # A lower-circuit locked open has no evidenced sell-side liquidity.
                    # Keep the exit pending; do not fabricate a fill.
                    continue
                pending.pop(instrument)
                if instrument in positions:
                    close_position(instrument, day, bar.open, signal.reason)
                else:
                    cancelled_signal_count += 1
                continue
            pending.pop(instrument)
            if bar is None:
                expired_entry_count += 1
                continue
            if bar.open_lock_side == "upper":
                rejected_entry_count += 1
                continue
            if (bar.volume <= 0 or (
                    config.max_participation_rate is not None
                    and signal.quantity > bar.volume * config.max_participation_rate
            )):
                rejected_entry_count += 1
                continue
            entry_price = fill_price(bar.open, "buy")
            notional = signal.quantity * entry_price
            entry_cost = notional * cost.fee_rate_for("buy") + cost.fixed_fee_for("buy")
            stop_exit_fill = signal.stop_price * (1 - cost.execution_rate)
            stop_exit_cost = ((signal.stop_price - stop_exit_fill) * signal.quantity
                              + stop_exit_fill * signal.quantity * cost.fee_rate_for("sell")
                              + cost.fixed_fee_for("sell"))
            open_marks = {name: item.open for name, item in todays.items()}
            current_family_equity = family_equity(signal.family, open_marks)
            risk_wall.update_equity(signal.family, day, current_family_equity)
            risk_decision = risk_wall.evaluate_entry(
                family=signal.family, instrument_id=instrument, quantity=signal.quantity,
                open_price=bar.open, fill_price=entry_price, stop_price=signal.stop_price,
                entry_cost=entry_cost, stop_exit_cost=stop_exit_cost,
                current_equity=current_family_equity, session_date=day,
                instrument_already_open=instrument in positions,
            )
            risk_decisions.append(risk_decision)
            if not risk_decision.accepted:
                rejected_entry_count += 1
                continue
            if ((signal.target_price is not None and signal.target_price <= entry_price)
                    or notional > config.max_position_notional
                    or notional + entry_cost > cash_by_family[signal.family]):
                rejected_entry_count += 1
                continue
            cash_by_family[signal.family] -= notional + entry_cost
            total_costs += entry_cost
            entry_execution_cost = abs(entry_price - bar.open) * signal.quantity
            total_execution_costs += entry_execution_cost
            traded_notional += notional
            positions[instrument] = _Position(
                instrument, signal.quantity, day, session_index[day], entry_price,
                entry_cost, entry_execution_cost, signal.stop_price, signal.target_price, signal.family,
            )
            risk_wall.record_entry(signal.family, OpenRiskPosition(
                instrument, signal.quantity, entry_price, signal.stop_price, stop_exit_cost, entry_cost,
            ))
            filled_entry_count += 1

        # Intraday protective exits; ambiguous stop/target bars resolve to stop.
        for instrument, pos in list(positions.items()):
            bar = todays.get(instrument)
            if bar is None:
                continue
            if bar.open <= pos.stop_price:
                if bar.open_lock_side == "lower":
                    raise BacktestError(
                        f"cannot assume stop-gap fill for {instrument}: lower circuit locked at open"
                    )
                close_position(instrument, day, bar.open, "stop_gap")
            elif pos.target_price is not None and bar.open >= pos.target_price:
                close_position(instrument, day, bar.open, "target_gap")
            elif bar.low <= pos.stop_price:
                if bar.close_lock_side == "lower":
                    raise BacktestError(
                        f"cannot assume intraday stop fill for {instrument}: lower circuit locked at close"
                    )
                close_position(instrument, day, pos.stop_price, "stop")
            elif pos.target_price is not None and bar.high >= pos.target_price:
                close_position(instrument, day, pos.target_price, "target")
            else:
                last_close[instrument] = bar.close

        # Mark open positions to close; a missing bar uses last known close.
        market_value = 0.0
        net_unrealized_pnl = 0.0
        estimated_exit_costs = 0.0
        for instrument, pos in positions.items():
            bar = todays.get(instrument)
            if bar is not None:
                last_close[instrument] = bar.close
                last_price_date[instrument] = day
                last_price_session_index[instrument] = session_index[day]
            mark = last_close.get(instrument, pos.entry_price)
            market_value += mark * pos.quantity
            estimated_exit_fill = fill_price(mark, "sell")
            estimated_execution = abs(mark - estimated_exit_fill) * pos.quantity
            estimated_fee = estimated_exit_fill * pos.quantity * cost.fee_rate_for("sell") + cost.fixed_fee_for("sell")
            estimated_exit_costs += estimated_execution + estimated_fee
            net_unrealized_pnl += ((mark - pos.entry_price) * pos.quantity - pos.entry_cost
                                   - estimated_execution - estimated_fee)
        ages = tuple(
            (instrument, last_price_date[instrument], session_index[day] - last_price_session_index[instrument])
            for instrument in sorted(positions)
        )
        cash = sum(cash_by_family.values())
        gross_equity = cash + market_value
        family_balances = tuple((family, cash_by_family[family]) for family in StrategyFamily)
        curve.append(EquityPoint(day, cash, market_value, gross_equity - estimated_exit_costs, ages,
                                 net_unrealized_pnl, estimated_exit_costs, gross_equity, family_balances))
        for family in StrategyFamily:
            risk_wall.update_equity(family, day, family_equity(family))

        # Signals are observed after the close. Resolve each instrument's
        # group independent of input list order, with exits first.
        grouped: dict[str, list[EntrySignal | ExitSignal]] = {}
        for signal in signals.get(day, ()):
            grouped.setdefault(signal.instrument_id, []).append(signal)
        for instrument, day_group in grouped.items():
            entries = [signal for signal in day_group if isinstance(signal, EntrySignal)]
            exits = [signal for signal in day_group if isinstance(signal, ExitSignal)]
            if instrument not in todays:
                rejected_entry_count += len(entries)
                entries = []
            existing = pending.get(instrument)
            if existing and isinstance(existing[0], ExitSignal):
                # A pending exit is never replaced; all subsequent signals are
                # explicitly cancelled while it waits for an available bar.
                cancelled_signal_count += len(entries) + len(exits)
                continue
            if exits:
                if existing and isinstance(existing[0], EntrySignal):
                    pending.pop(instrument)
                    cancelled_signal_count += 1
                ordered_exits = sorted(exits, key=lambda signal: signal.reason)
                selected = ordered_exits[0]
                cancelled_signal_count += len(ordered_exits) - 1 + len(entries)
                pending[instrument] = (selected, session_index[day] + 1)
            elif entries:
                if existing:
                    cancelled_signal_count += len(entries)
                elif len(entries) > 1:
                    # Ambiguous same-session entries are all cancelled rather
                    # than choosing by caller-supplied list order.
                    cancelled_signal_count += len(entries)
                else:
                    pending[instrument] = (entries[0], session_index[day] + 1)

    peak = config.initial_cash
    max_dd = 0.0
    for point in curve:
        peak = max(peak, point.equity)
        if peak > 0:
            max_dd = max(max_dd, (peak - point.equity) / peak)
    final_equity = curve[-1].equity if curve else config.initial_cash
    returns = [
        curve[i].equity / curve[i - 1].equity - 1
        for i in range(1, len(curve)) if curve[i - 1].equity > 0
    ]
    volatility = stdev(returns) * sqrt(252) if len(returns) > 1 else 0.0
    avg_return = mean(returns) if returns else 0.0
    downside = [min(value, 0.0) for value in returns]
    downside_deviation = sqrt(mean(value * value for value in downside)) if downside else 0.0
    winners = [trade.net_pnl for trade in completed if trade.net_pnl > 0]
    losers = [trade.net_pnl for trade in completed if trade.net_pnl < 0]
    gross_wins = sum(winners)
    gross_losses = abs(sum(losers))
    average_equity = mean(point.equity for point in curve) if curve else config.initial_cash
    elapsed_sessions = max(0, len(curve) - 1)
    annualized_return = (
        ((final_equity / config.initial_cash) ** (252 / elapsed_sessions) - 1) * 100
        if elapsed_sessions and final_equity > 0 else 0.0
    )
    exposures = [point.market_value / point.equity * 100 for point in curve if point.equity > 0]
    return BacktestResult(
        initial_cash=config.initial_cash,
        final_equity=final_equity,
        net_return_pct=(final_equity / config.initial_cash - 1) * 100,
        max_drawdown_pct=max_dd * 100,
        trades=tuple(completed),
        equity_curve=tuple(curve),
        total_costs=total_costs,
        gross_realized_pnl=sum(trade.gross_pnl for trade in completed),
        net_realized_pnl=sum(trade.net_pnl for trade in completed),
        win_rate_pct=(len(winners) / len(completed) * 100) if completed else 0.0,
        profit_factor=_ratio(gross_wins, gross_losses),
        average_win=mean(winners) if winners else 0.0,
        average_loss=mean(losers) if losers else 0.0,
        average_holding_sessions=mean(trade.holding_sessions for trade in completed) if completed else 0.0,
        turnover_ratio=traded_notional / average_equity if average_equity > 0 else 0.0,
        annualized_volatility_pct=volatility * 100,
        sharpe_ratio=_ratio(avg_return * 252, volatility),
        sortino_ratio=_ratio(avg_return * 252, downside_deviation * sqrt(252)),
        open_position_count=len(positions),
        unfilled_signal_count=len(pending),
        rejected_entry_count=rejected_entry_count,
        filled_entry_count=filled_entry_count,
        filled_exit_count=filled_exit_count,
        expired_entry_count=expired_entry_count,
        cancelled_signal_count=cancelled_signal_count,
        pending_exit_count=sum(isinstance(signal, ExitSignal) for signal, _ in pending.values()),
        pending_exit_instrument_ids=tuple(sorted(
            instrument for instrument, (signal, _) in pending.items()
            if isinstance(signal, ExitSignal)
        )),
        corporate_action_records=tuple(corporate_action_records),
        risk_decisions=tuple(risk_decisions),
        risk_state_snapshot=risk_wall.snapshot(),
        net_unrealized_pnl=curve[-1].net_unrealized_pnl if curve else 0.0,
        estimated_exit_costs=curve[-1].estimated_exit_costs if curve else 0.0,
        expectancy=mean(trade.net_pnl for trade in completed) if completed else 0.0,
        annualized_return_pct=annualized_return,
        average_exposure_pct=mean(exposures) if exposures else 0.0,
        maximum_exposure_pct=max(exposures) if exposures else 0.0,
        execution_costs=total_execution_costs,
        family_cash_balances=tuple((family, cash_by_family[family]) for family in StrategyFamily),
    )
