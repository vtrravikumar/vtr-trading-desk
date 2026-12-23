from datetime import date, datetime, timezone

import pytest

from vtr_trading_desk.market_data import DailyBar
from vtr_trading_desk.market_data_provider import (
    InMemoryDailyBarProvider,
    InstrumentRef,
    MarketDataProviderError,
)


def bar(day: int, close: float = 101.0) -> DailyBar:
    return DailyBar(
        instrument_id="NSE:INE123A01016",
        session_date=date(2026, 12, day),
        open=100.0,
        high=max(102.0, close),
        low=min(99.0, close),
        close=close,
        volume=1000,
        source="synthetic_fixture",
        observed_at=datetime(2026, 12, day, 12, 0, tzinfo=timezone.utc),
    )


def instrument() -> InstrumentRef:
    return InstrumentRef(
        instrument_id="NSE:INE123A01016",
        exchange="NSE",
        isin="INE123A01016",
        provider="synthetic_fixture",
        provider_instrument_key="fixture-1",
    )


def test_provider_returns_only_requested_completed_daily_bars():
    provider = InMemoryDailyBarProvider([bar(1), bar(2, 103.0), bar(3, 104.0)])
    rows = provider.get_daily_bars(instrument(), date(2026, 12, 2), date(2026, 12, 3))
    assert [row.session_date for row in rows] == [date(2026, 12, 2), date(2026, 12, 3)]
    assert rows[0].close == 103.0
    assert provider.provider_name == "synthetic_fixture"


def test_provider_returns_empty_when_requested_range_has_no_fixture_data():
    provider = InMemoryDailyBarProvider([bar(1)])
    assert provider.get_daily_bars(instrument(), date(2026, 12, 2), date(2026, 12, 3)) == []


def test_provider_rejects_unknown_instrument():
    provider = InMemoryDailyBarProvider([bar(1)])
    other = InstrumentRef("NSE:OTHER", "NSE", "INE000A00000", "synthetic_fixture", "other")
    with pytest.raises(MarketDataProviderError, match="not available"):
        provider.get_daily_bars(other, date(2026, 12, 1), date(2026, 12, 3))


def test_provider_rejects_reversed_date_range():
    provider = InMemoryDailyBarProvider([bar(1)])
    with pytest.raises(MarketDataProviderError, match="start_date"):
        provider.get_daily_bars(instrument(), date(2026, 12, 3), date(2026, 12, 1))


def test_provider_rejects_mixed_instrument_fixture():
    with pytest.raises(MarketDataProviderError, match="exactly one instrument"):
        InMemoryDailyBarProvider([bar(1), DailyBar(
            instrument_id="NSE:OTHER", session_date=date(2026, 12, 2),
            open=10, high=11, low=9, close=10, volume=10,
            source="synthetic_fixture",
            observed_at=datetime(2026, 12, 2, 12, 0, tzinfo=timezone.utc),
        )])
