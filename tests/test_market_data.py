from datetime import date, datetime, timezone
import pytest
from vtr_trading_desk.market_data import DailyBar, MarketDataError, atr, rsi, sma, validate_daily_bars

def bar(day, close, high=None, low=None, source="synthetic"):
    return DailyBar("NSE:TEST", date(2026, 1, day), close,
        high if high is not None else close + 1,
        low if low is not None else close - 1, close, 1000, source,
        datetime(2026, 1, day, 16, tzinfo=timezone.utc))

def test_bars_sorted_and_provenance_required():
    rows = validate_daily_bars([bar(2, 12), bar(1, 10)])
    assert [x.session_date.day for x in rows] == [1, 2]
    with pytest.raises(MarketDataError, match="provenance"):
        validate_daily_bars([bar(1, 10, source="")])

def test_duplicate_and_invalid_ohlc_rejected():
    with pytest.raises(MarketDataError, match="duplicate"):
        validate_daily_bars([bar(1, 10), bar(1, 11)])
    with pytest.raises(MarketDataError, match="high"):
        validate_daily_bars([bar(1, 10, high=9, low=8)])

def test_naive_timestamp_and_negative_volume_rejected():
    item = bar(1, 10)
    naive = DailyBar(**{**item.__dict__, "observed_at": datetime(2026, 1, 1)})
    with pytest.raises(MarketDataError, match="timezone-aware"):
        validate_daily_bars([naive])
    negative = DailyBar(**{**item.__dict__, "volume": -1})
    with pytest.raises(MarketDataError, match="volume"):
        validate_daily_bars([negative])

def test_sma_is_trailing():
    assert sma([1, 2, 3, 4, 5], 3) == [None, None, 2.0, 3.0, 4.0]

def test_rsi_warmup_and_bounds():
    values = rsi([float(x) for x in range(10, 26)], 5)
    assert values[:5] == [None] * 5
    assert values[5] == 100.0
    assert all(x is None or 0 <= x <= 100 for x in values)

def test_atr_includes_previous_close_gap():
    rows = [bar(1, 10, 11, 9), bar(2, 12, 14, 11), bar(3, 11, 12, 9)]
    values = atr(rows, 2)
    assert values[:2] == [None, None]
    assert values[2] == pytest.approx(3.5)

def test_invalid_period_rejected():
    with pytest.raises(MarketDataError):
        sma([1, 2], 0)
