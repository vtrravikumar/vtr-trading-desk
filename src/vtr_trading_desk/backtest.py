"""Deterministic long-only daily-bar backtesting primitives.

Signals formed after a session close are executed no earlier than the next
available session open. This module is a research simulator, not an order router.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from math import isfinite, sqrt
from statistics import mean, stdev
from typing import Mapping, Sequence

from .market_data import DailyBar, MarketDataError, validate_daily_bars


class BacktestError(ValueError):
    """Invalid backtest inputs or unsupported simulation state."""


@dataclass(frozen=True)
class CostModel:
    brokerage_bps: float = 0.0
    statutory_bps: float = 0.0
    slippage_bps: float = 0.0
    spread_bps: float = 0.0

    def __post_init__(self) -> None:
        for name, value in vars(self).items():
            if not isfinite(value) or value < 0:
                raise BacktestError(f"{name} must be finite and non-negative")

    @property
    def fee_rate(self) -> float:
        return (self.brokerage_bps + self.statutory_bps) / 10_000

    @property
    def execution_rate(self) -> float:
        return (self.slippage_bps + self.spread_bps / 2) / 10_000


@dataclass(frozen=True)
class EntrySignal:
    instrument_id: str
    quantity: int
    stop_price: float
    target_price: float | None = None


@dataclass(frozen=True)
class ExitSignal:
    instrument_id: str
    reason: str = "signal"


@dataclass(frozen=True)
class BacktestConfig:
    initial_cash: float
    max_position_notional: float
    costs: CostModel = CostModel()

    def __post_init__(self) -> None:
        if not isfinite(self.initial_cash) or self.initial_cash <= 0:
            raise BacktestError("initial_cash must be finite and positive")
        if (not isfinite(self.max_position_notional)
                or self.max_position_notional <= 0
                or self.max_position_notional > self.initial_cash):
            raise BacktestError("max_position_notional must be positive and no greater than initial_cash")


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
    exit_reason: str
    holding_sessions: int


@dataclass(frozen=True)
class EquityPoint:
    session_date: date
    cash: float
    market_value: float
    equity: float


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


@dataclass
class _Position:
    instrument_id: str
    quantity: int
    entry_date: date
    entry_session_index: int
    entry_price: float
    entry_cost: float
    stop_price: float
    target_price: float | None


def _validate_signal(signal: EntrySignal) -> None:
    if not signal.instrument_id:
        raise BacktestError("entry signal requires instrument_id")
    if isinstance(signal.quantity, bool) or not isinstance(signal.quantity, int) or signal.quantity <= 0:
        raise BacktestError("entry quantity must be a positive integer")
    if not isfinite(signal.stop_price) or signal.stop_price <= 0:
        raise BacktestError("entry stop_price must be finite and positive")
    if signal.target_price is not None and (
        not isfinite(signal.target_price) or signal.target_price <= signal.stop_price
    ):
        raise BacktestError("target_price must be finite and above stop_price")


def _ratio(numerator: float, denominator: float) -> float | None:
    return numerator / denominator if denominator > 0 else None


def run_backtest(
    bars: Mapping[str, Sequence[DailyBar]],
    signals: Mapping[date, Sequence[EntrySignal | ExitSignal]],
    config: BacktestConfig,
) -> BacktestResult:
    """Run a reproducible long-only daily-bar simulation.

    Signals keyed to date D are observed after D's close and queued for the
    next available session for that instrument. Entry/exit market fills occur
    at the next bar open with adverse slippage and half-spread. Stops/targets
    are checked against the daily range; if both are touched, stop wins.
    Open gaps through a stop/target fill at the open (then costs are applied).
    Entries are rejected, not partially filled, if cash or notional is insufficient.
    """
    if not bars:
        raise BacktestError("at least one instrument series is required")
    normalized: dict[str, list[DailyBar]] = {}
    for instrument_id, series in bars.items():
        if not instrument_id:
            raise BacktestError("instrument key cannot be empty")
        try:
            rows = validate_daily_bars(series, instrument_id)
        except MarketDataError as exc:
            raise BacktestError(str(exc)) from exc
        normalized[instrument_id] = rows

    all_dates = sorted({bar.session_date for rows in normalized.values() for bar in rows})
    by_instrument_date = {
        instrument: {bar.session_date: bar for bar in rows}
        for instrument, rows in normalized.items()
    }
    for day, day_signals in signals.items():
        if day not in all_dates:
            raise BacktestError(f"signal date {day} has no market session")
        seen_instruments: set[str] = set()
        for signal in day_signals:
            if signal.instrument_id not in normalized:
                raise BacktestError(f"signal instrument not found: {signal.instrument_id}")
            if signal.instrument_id in seen_instruments:
                raise BacktestError(f"multiple signals for {signal.instrument_id} on {day}")
            seen_instruments.add(signal.instrument_id)
            if isinstance(signal, EntrySignal):
                _validate_signal(signal)
            elif not isinstance(signal, ExitSignal):
                raise BacktestError("unsupported signal type")

    cash = config.initial_cash
    positions: dict[str, _Position] = {}
    pending: dict[str, EntrySignal | ExitSignal] = {}
    completed: list[Trade] = []
    curve: list[EquityPoint] = []
    total_costs = 0.0
    traded_notional = 0.0
    rejected_entry_count = 0
    last_close: dict[str, float] = {}
    session_index = {day: i for i, day in enumerate(all_dates)}
    cost = config.costs

    def fill_price(reference: float, side: str) -> float:
        factor = cost.execution_rate
        return reference * (1 + factor if side == "buy" else 1 - factor)

    def close_position(instrument: str, day: date, reference: float, reason: str) -> None:
        nonlocal cash, total_costs, traded_notional
        pos = positions.pop(instrument)
        price = fill_price(reference, "sell")
        gross = (price - pos.entry_price) * pos.quantity
        exit_cost = price * pos.quantity * cost.fee_rate
        proceeds = price * pos.quantity - exit_cost
        cash += proceeds
        total_costs += exit_cost
        traded_notional += price * pos.quantity
        completed.append(Trade(
            instrument, pos.entry_date, day, pos.quantity, pos.entry_price, price,
            pos.entry_cost, exit_cost, gross, gross - pos.entry_cost - exit_cost,
            reason, session_index[day] - pos.entry_session_index,
        ))

    for day in all_dates:
        todays = {instrument: mapping[day] for instrument, mapping in by_instrument_date.items() if day in mapping}

        # Execute orders created from the previous session's close.
        for instrument in list(pending):
            bar = todays.get(instrument)
            if bar is None:
                continue
            signal = pending.pop(instrument)
            if isinstance(signal, ExitSignal):
                if instrument in positions:
                    close_position(instrument, day, bar.open, signal.reason)
                continue
            if instrument in positions:
                rejected_entry_count += 1
                continue
            entry_price = fill_price(bar.open, "buy")
            notional = signal.quantity * entry_price
            entry_cost = notional * cost.fee_rate
            if (bar.open <= signal.stop_price
                    or signal.stop_price >= entry_price
                    or (signal.target_price is not None and signal.target_price <= entry_price)
                    or notional > config.max_position_notional
                    or notional + entry_cost > cash):
                rejected_entry_count += 1
                continue
            cash -= notional + entry_cost
            total_costs += entry_cost
            traded_notional += notional
            positions[instrument] = _Position(
                instrument, signal.quantity, day, session_index[day], entry_price,
                entry_cost, signal.stop_price, signal.target_price,
            )

        # Intraday protective exits; ambiguous stop/target bars resolve to stop.
        for instrument, pos in list(positions.items()):
            bar = todays.get(instrument)
            if bar is None:
                continue
            if bar.open <= pos.stop_price:
                close_position(instrument, day, bar.open, "stop_gap")
            elif pos.target_price is not None and bar.open >= pos.target_price:
                close_position(instrument, day, bar.open, "target_gap")
            elif bar.low <= pos.stop_price:
                close_position(instrument, day, pos.stop_price, "stop")
            elif pos.target_price is not None and bar.high >= pos.target_price:
                close_position(instrument, day, pos.target_price, "target")
            else:
                last_close[instrument] = bar.close

        # Mark open positions to close; a missing bar uses last known close.
        market_value = 0.0
        for instrument, pos in positions.items():
            bar = todays.get(instrument)
            if bar is not None:
                last_close[instrument] = bar.close
            mark = last_close.get(instrument, pos.entry_price)
            market_value += mark * pos.quantity
        curve.append(EquityPoint(day, cash, market_value, cash + market_value))

        # Today's close signals become eligible only on the next available bar.
        for signal in signals.get(day, ()):
            pending[signal.instrument_id] = signal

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
    )
