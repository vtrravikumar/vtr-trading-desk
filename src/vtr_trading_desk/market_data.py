"""Validated daily OHLCV records and deterministic trailing indicators."""
from __future__ import annotations
from dataclasses import dataclass
from datetime import date, datetime
from math import isfinite
from typing import Iterable, Sequence

class MarketDataError(ValueError):
    """Invalid or incomplete normalized market data."""

@dataclass(frozen=True)
class DailyBar:
    instrument_id: str
    session_date: date
    open: float
    high: float
    low: float
    close: float
    volume: int
    source: str
    observed_at: datetime
    lower_circuit: float | None = None
    upper_circuit: float | None = None
    open_lock_side: str | None = None
    close_lock_side: str | None = None

def validate_daily_bars(bars: Iterable[DailyBar], instrument_id: str | None = None) -> list[DailyBar]:
    """Validate one instrument's bars; missing sessions are not inferred."""
    rows = list(bars)
    if not rows:
        raise MarketDataError("at least one daily bar is required")
    expected = instrument_id or rows[0].instrument_id
    seen: set[date] = set()
    for bar in rows:
        if not bar.instrument_id or bar.instrument_id != expected:
            raise MarketDataError("all bars must belong to the requested instrument")
        if bar.session_date in seen:
            raise MarketDataError(f"duplicate session: {bar.session_date}")
        seen.add(bar.session_date)
        if not isinstance(bar.source, str) or not bar.source.strip():
            raise MarketDataError("every bar requires source provenance")
        if bar.observed_at.tzinfo is None:
            raise MarketDataError("observed_at must be timezone-aware")
        values = (bar.open, bar.high, bar.low, bar.close)
        if not all(isfinite(x) and x > 0 for x in values):
            raise MarketDataError("OHLC values must be finite and positive")
        if isinstance(bar.volume, bool) or not isinstance(bar.volume, int) or bar.volume < 0:
            raise MarketDataError("volume must be a non-negative integer")
        if (bar.lower_circuit is None) != (bar.upper_circuit is None):
            raise MarketDataError("both lower_circuit and upper_circuit must be supplied together")
        if bar.lower_circuit is not None:
            if (not isfinite(bar.lower_circuit) or not isfinite(bar.upper_circuit)
                    or bar.lower_circuit <= 0 or bar.upper_circuit <= bar.lower_circuit):
                raise MarketDataError("circuit bands must be finite, positive and ordered")
            if min(values) < bar.lower_circuit or max(values) > bar.upper_circuit:
                raise MarketDataError("OHLC values must remain within declared circuit bands")
        elif bar.open_lock_side is not None or bar.close_lock_side is not None:
            raise MarketDataError("locked-side flags require declared circuit bands")
        if bar.open_lock_side not in (None, "upper", "lower"):
            raise MarketDataError("open_lock_side must be upper, lower or None")
        if bar.close_lock_side not in (None, "upper", "lower"):
            raise MarketDataError("close_lock_side must be upper, lower or None")
        if bar.open_lock_side == "upper" and bar.open != bar.upper_circuit:
            raise MarketDataError("upper-locked open must equal upper circuit")
        if bar.open_lock_side == "lower" and bar.open != bar.lower_circuit:
            raise MarketDataError("lower-locked open must equal lower circuit")
        if bar.close_lock_side == "upper" and bar.close != bar.upper_circuit:
            raise MarketDataError("upper-locked close must equal upper circuit")
        if bar.close_lock_side == "lower" and bar.close != bar.lower_circuit:
            raise MarketDataError("lower-locked close must equal lower circuit")
        if bar.high < max(bar.open, bar.close, bar.low):
            raise MarketDataError("high must be at least open, close and low")
        if bar.low > min(bar.open, bar.close, bar.high):
            raise MarketDataError("low must be no greater than open, close and high")
    return sorted(rows, key=lambda x: x.session_date)

def _period(period: int) -> None:
    if isinstance(period, bool) or not isinstance(period, int) or period < 1:
        raise MarketDataError("period must be a positive integer")

def sma(values: Sequence[float], period: int) -> list[float | None]:
    """Trailing SMA; output at t uses values through t only."""
    _period(period)
    result: list[float | None] = []
    rolling = 0.0
    for i, value in enumerate(values):
        if not isfinite(value):
            raise MarketDataError("indicator input must be finite")
        rolling += value
        if i >= period:
            rolling -= values[i - period]
        result.append(rolling / period if i >= period - 1 else None)
    return result

def rsi(closes: Sequence[float], period: int = 14) -> list[float | None]:
    """Wilder RSI; first value follows period completed price changes."""
    _period(period)
    if any(not isfinite(x) or x <= 0 for x in closes):
        raise MarketDataError("RSI closes must be finite and positive")
    result: list[float | None] = [None] * len(closes)
    if len(closes) <= period:
        return result
    changes = [closes[i] - closes[i - 1] for i in range(1, len(closes))]
    gains = [max(x, 0.0) for x in changes]
    losses = [max(-x, 0.0) for x in changes]
    avg_gain, avg_loss = sum(gains[:period]) / period, sum(losses[:period]) / period
    def score(gain: float, loss: float) -> float:
        if loss == 0:
            return 100.0 if gain > 0 else 50.0
        if gain == 0:
            return 0.0
        return 100.0 - 100.0 / (1.0 + gain / loss)
    result[period] = score(avg_gain, avg_loss)
    for i in range(period, len(changes)):
        avg_gain = (avg_gain * (period - 1) + gains[i]) / period
        avg_loss = (avg_loss * (period - 1) + losses[i]) / period
        result[i + 1] = score(avg_gain, avg_loss)
    return result

def atr(bars: Sequence[DailyBar], period: int = 14) -> list[float | None]:
    """Wilder ATR including gaps from the previous close."""
    _period(period)
    result: list[float | None] = [None] * len(bars)
    if len(bars) <= period:
        return result
    tr = []
    for i, bar in enumerate(bars):
        if i == 0:
            tr.append(bar.high - bar.low)
        else:
            prev = bars[i - 1].close
            tr.append(max(bar.high - bar.low, abs(bar.high - prev), abs(bar.low - prev)))
    current = sum(tr[1:period + 1]) / period
    result[period] = current
    for i in range(period + 1, len(bars)):
        current = (current * (period - 1) + tr[i]) / period
        result[i] = current
    return result
