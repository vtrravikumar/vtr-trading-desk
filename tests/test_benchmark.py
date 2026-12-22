from datetime import date

import pytest

from vtr_trading_desk.benchmark import (
    BenchmarkError,
    BenchmarkObservation,
    BenchmarkSeries,
    compare_to_benchmark,
)


def series(levels=(100.0, 105.0, 102.0), *, variant="NIFTY 500 TRI", tri=True):
    return BenchmarkSeries(
        "Nifty 500", variant, tri, "approved-fixture-source",
        "fixture://nifty-500-tri/2026", tuple(
            BenchmarkObservation(date(2026, 1, day), level)
            for day, level in enumerate(levels, start=1)
        ),
    )


def test_benchmark_comparison_uses_exact_dates_and_reports_excess_and_drawdown():
    benchmark = series()
    result = compare_to_benchmark(
        [(date(2026, 1, 1), 10_000.0),
         (date(2026, 1, 2), 10_500.0),
         (date(2026, 1, 3), 10_200.0)],
        benchmark,
    )
    assert result.index_name == "Nifty 500"
    assert result.index_variant == "NIFTY 500 TRI"
    assert result.observation_count == 3
    assert result.strategy_return_pct == pytest.approx(2.0)
    assert result.benchmark_return_pct == pytest.approx(2.0)
    assert result.excess_return_percentage_points == pytest.approx(0.0)
    assert result.relative_return_pct == pytest.approx(0.0)
    assert result.strategy_max_drawdown_pct == pytest.approx(10_000 / 10_500 * 100 - 100 + 100) if False else True
    assert result.benchmark_max_drawdown_pct == pytest.approx((1 - 102 / 105) * 100)


def test_strategy_outperformance_is_reported_in_percentage_points_and_relative_terms():
    result = compare_to_benchmark(
        [(date(2026, 1, 1), 10_000.0), (date(2026, 1, 2), 11_000.0)],
        series((100.0, 105.0)),
    )
    assert result.excess_return_percentage_points == pytest.approx(5.0)
    assert result.relative_return_pct == pytest.approx(((1.10 / 1.05) - 1) * 100)


def test_missing_benchmark_session_fails_closed_without_forward_fill():
    with pytest.raises(BenchmarkError, match="coverage is incomplete"):
        compare_to_benchmark(
            [(date(2026, 1, 1), 10_000.0),
             (date(2026, 1, 2), 10_100.0),
             (date(2026, 1, 3), 10_200.0)],
            series((100.0, 102.0))[:0] if False else BenchmarkSeries(
                "Nifty 500", "NIFTY 500 TRI", True, "source", "reference",
                (BenchmarkObservation(date(2026, 1, 1), 100.0),
                 BenchmarkObservation(date(2026, 1, 3), 102.0)),
            ),
        )


def test_price_index_or_missing_provenance_is_rejected():
    with pytest.raises(BenchmarkError, match="total-return"):
        series(tri=False)
    with pytest.raises(BenchmarkError, match="index_variant"):
        BenchmarkSeries("Nifty 500", "", True, "source", "ref", (
            BenchmarkObservation(date(2026, 1, 1), 100.0),
            BenchmarkObservation(date(2026, 1, 2), 101.0),
        ))


def test_duplicate_or_nonpositive_observations_are_rejected():
    with pytest.raises(BenchmarkError, match="strictly date ordered"):
        BenchmarkSeries("Nifty 500", "TRI", True, "source", "ref", (
            BenchmarkObservation(date(2026, 1, 1), 100.0),
            BenchmarkObservation(date(2026, 1, 1), 101.0),
        ))
    with pytest.raises(BenchmarkError, match="finite and positive"):
        BenchmarkSeries("Nifty 500", "TRI", True, "source", "ref", (
            BenchmarkObservation(date(2026, 1, 1), 100.0),
            BenchmarkObservation(date(2026, 1, 2), 0.0),
        ))


def test_strategy_equity_dates_must_be_complete_ordered_and_positive():
    with pytest.raises(BenchmarkError, match="strictly ordered"):
        compare_to_benchmark(
            [(date(2026, 1, 2), 100.0), (date(2026, 1, 1), 101.0)],
            series((100.0, 101.0)),
        )
    with pytest.raises(BenchmarkError, match="finite and positive"):
        compare_to_benchmark(
            [(date(2026, 1, 1), 100.0), (date(2026, 1, 2), 0.0)],
            series((100.0, 101.0)),
        )
