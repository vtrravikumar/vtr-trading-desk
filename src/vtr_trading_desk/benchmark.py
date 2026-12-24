"""Provenance-checked benchmark comparison for deterministic backtests.

This module consumes caller-supplied total-return-index observations. It does
not fetch data, infer index variants, fill missing sessions, or substitute a
price index for a TRI series.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from math import isfinite
from typing import Sequence


class BenchmarkError(ValueError):
    """Invalid, incomplete, or mismatched benchmark comparison input."""


@dataclass(frozen=True)
class BenchmarkObservation:
    session_date: date
    index_level: float


@dataclass(frozen=True)
class BenchmarkSeries:
    index_name: str
    index_variant: str
    is_total_return: bool
    source: str
    source_reference: str
    observations: tuple[BenchmarkObservation, ...]

    def __post_init__(self) -> None:
        for field_name in ("index_name", "index_variant", "source", "source_reference"):
            value = getattr(self, field_name)
            if not isinstance(value, str) or not value.strip():
                raise BenchmarkError(f"{field_name} is required for benchmark provenance")
        if type(self.is_total_return) is not bool or not self.is_total_return:
            raise BenchmarkError("benchmark must explicitly be a total-return index (TRI)")
        if not isinstance(self.observations, tuple) or len(self.observations) < 2:
            raise BenchmarkError("at least two benchmark observations are required")
        previous: date | None = None
        for item in self.observations:
            if not isinstance(item, BenchmarkObservation):
                raise BenchmarkError("observations must contain BenchmarkObservation records")
            if type(item.session_date) is not date:
                raise BenchmarkError("benchmark session_date must be a date")
            if previous is not None and item.session_date <= previous:
                raise BenchmarkError("benchmark observations must be strictly date ordered and unique")
            if (isinstance(item.index_level, bool) or not isinstance(item.index_level, (int, float))
                    or not isfinite(item.index_level) or item.index_level <= 0):
                raise BenchmarkError("benchmark index levels must be finite and positive")
            previous = item.session_date


@dataclass(frozen=True)
class BenchmarkComparison:
    index_name: str
    index_variant: str
    source: str
    source_reference: str
    start_date: date
    end_date: date
    observation_count: int
    strategy_return_pct: float
    benchmark_return_pct: float
    excess_return_percentage_points: float
    relative_return_pct: float
    strategy_annualized_return_pct: float
    benchmark_annualized_return_pct: float
    strategy_max_drawdown_pct: float
    benchmark_max_drawdown_pct: float


def _annualized_return(start: float, end: float, sessions: int) -> float:
    if sessions < 1:
        raise BenchmarkError("comparison requires at least one completed return interval")
    return ((end / start) ** (252 / sessions) - 1) * 100


def _max_drawdown(values: Sequence[float]) -> float:
    peak = values[0]
    worst = 0.0
    for value in values:
        peak = max(peak, value)
        worst = max(worst, (1 - value / peak) * 100)
    return worst


def compare_to_benchmark(
    strategy_equity: Sequence[tuple[date, float]],
    benchmark: BenchmarkSeries,
) -> BenchmarkComparison:
    """Compare strategy equity with exact-date TRI observations.

    Every strategy equity date must have a benchmark observation. No forward
    fill, interpolation, date dropping, or silent index substitution occurs.
    Returns are measured from the first to last supplied equity observation.
    """
    if len(strategy_equity) < 2:
        raise BenchmarkError("at least two strategy equity observations are required")
    previous: date | None = None
    strategy_values: list[float] = []
    strategy_dates: list[date] = []
    for item in strategy_equity:
        if not isinstance(item, tuple) or len(item) != 2:
            raise BenchmarkError("strategy_equity must contain (date, equity) pairs")
        day, equity = item
        if type(day) is not date:
            raise BenchmarkError("strategy equity dates must be date values")
        if previous is not None and day <= previous:
            raise BenchmarkError("strategy equity dates must be strictly ordered and unique")
        if (isinstance(equity, bool) or not isinstance(equity, (int, float))
                or not isfinite(equity) or equity <= 0):
            raise BenchmarkError("strategy equity values must be finite and positive")
        strategy_dates.append(day)
        strategy_values.append(float(equity))
        previous = day

    levels = {item.session_date: float(item.index_level) for item in benchmark.observations}
    missing = [day.isoformat() for day in strategy_dates if day not in levels]
    if missing:
        raise BenchmarkError(
            "benchmark coverage is incomplete for strategy sessions: " + ", ".join(missing[:5])
        )
    aligned = [levels[day] for day in strategy_dates]
    strategy_return = (strategy_values[-1] / strategy_values[0] - 1) * 100
    benchmark_return = (aligned[-1] / aligned[0] - 1) * 100
    return BenchmarkComparison(
        index_name=benchmark.index_name,
        index_variant=benchmark.index_variant,
        source=benchmark.source,
        source_reference=benchmark.source_reference,
        start_date=strategy_dates[0],
        end_date=strategy_dates[-1],
        observation_count=len(strategy_dates),
        strategy_return_pct=strategy_return,
        benchmark_return_pct=benchmark_return,
        excess_return_percentage_points=strategy_return - benchmark_return,
        relative_return_pct=((strategy_values[-1] / strategy_values[0]) /
                             (aligned[-1] / aligned[0]) - 1) * 100,
        strategy_annualized_return_pct=_annualized_return(
            strategy_values[0], strategy_values[-1], len(strategy_values) - 1
        ),
        benchmark_annualized_return_pct=_annualized_return(
            aligned[0], aligned[-1], len(aligned) - 1
        ),
        strategy_max_drawdown_pct=_max_drawdown(strategy_values),
        benchmark_max_drawdown_pct=_max_drawdown(aligned),
    )
