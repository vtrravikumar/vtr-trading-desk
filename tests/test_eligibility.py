from datetime import date, timedelta
from decimal import Decimal

from vtr_trading_desk.eligibility import evaluate_eligibility


def sessions():
    start = date(2026, 1, 1)
    # Synthetic calendar: deliberately supplied by caller, not inferred as NSE calendar.
    return [start + timedelta(days=index) for index in range(20)]


def instrument(kind="equity", **overrides):
    result = {
        "instrument_id": "NSE:EXAMPLE:EQ",
        "instrument_type": kind,
        "listing_status": "active",
        "sme_platform": False,
        "surveillance_status": "none",
        "trading_mode": "normal",
    }
    result.update(overrides)
    return result


def records(values=None):
    values = values or [Decimal("25000000")] * 20
    return [
        {
            "instrument_id": "NSE:EXAMPLE:EQ",
            "session_date": day.isoformat(),
            "traded_value_inr": str(value),
            "quality_status": "validated",
        }
        for day, value in zip(sessions(), values)
    ]


def evaluate(**kwargs):
    defaults = {
        "instrument": instrument(),
        "daily_records": records(),
        "expected_sessions": sessions(),
        "evaluation_date": "2026-01-20",
        "source_permission_status": "approved",
        "computed_at": "2026-01-20T18:00:00+05:30",
    }
    defaults.update(kwargs)
    return evaluate_eligibility(**defaults)


def test_stock_eligible_at_or_above_threshold():
    result = evaluate()
    assert result["status"] == "eligible"
    assert result["average_daily_traded_value_inr"] == 25_000_000


def test_confirmed_zero_activity_is_included_in_average():
    values = [Decimal("25000000")] * 19 + [Decimal("0")]
    result = evaluate(daily_records=records(values))
    assert result["status"] == "eligible"
    assert result["average_daily_traded_value_inr"] == 23_750_000


def test_below_threshold_is_ineligible():
    result = evaluate(daily_records=records([Decimal("10000000")] * 20))
    assert result["status"] == "ineligible"
    assert "below_traded_value_threshold" in result["reason_codes"]


def test_missing_session_is_unresolved_not_zero():
    result = evaluate(daily_records=records()[:-1])
    assert result["status"] == "unresolved"
    assert "missing_session_data" in result["reason_codes"]
    assert result["average_daily_traded_value_inr"] is None


def test_unapproved_source_permission_is_unresolved():
    result = evaluate(source_permission_status="unverified")
    assert result["status"] == "unresolved"
    assert "source_permission_unverified" in result["reason_codes"]


def test_restricted_instrument_is_ineligible():
    result = evaluate(instrument=instrument(surveillance_status="asm"))
    assert result["status"] == "ineligible"
    assert "restricted_trading" in result["reason_codes"]


def test_duplicate_session_is_unresolved():
    data = records()
    data.append(data[0])
    result = evaluate(daily_records=data)
    assert result["status"] == "unresolved"
    assert "invalid_market_data" in result["reason_codes"]


def test_etf_requires_fresh_aum_and_its_own_thresholds():
    result = evaluate(
        instrument=instrument("etf"),
        daily_records=records([Decimal("6000000")] * 20),
        etf_aum_inr="150000000",
        etf_aum_as_of_date="2026-01-01",
    )
    assert result["status"] == "eligible"


def test_etf_stale_aum_is_unresolved():
    result = evaluate(
        instrument=instrument("etf"),
        daily_records=records([Decimal("6000000")] * 20),
        etf_aum_inr="150000000",
        etf_aum_as_of_date="2025-11-01",
    )
    assert result["status"] == "unresolved"
    assert "stale_or_missing_aum" in result["reason_codes"]


def test_etf_below_aum_is_ineligible():
    result = evaluate(
        instrument=instrument("etf"),
        daily_records=records([Decimal("6000000")] * 20),
        etf_aum_inr="50000000",
        etf_aum_as_of_date="2026-01-01",
    )
    assert result["status"] == "ineligible"
    assert "below_aum_threshold" in result["reason_codes"]


def test_invalid_window_does_not_calculate_average():
    result = evaluate(expected_sessions=sessions()[:-1])
    assert result["status"] == "unresolved"
    assert "insufficient_sessions" in result["reason_codes"]
    assert result["average_daily_traded_value_inr"] is None


def test_prohibited_source_permission_is_ineligible():
    result = evaluate(source_permission_status="prohibited")
    assert result["status"] == "ineligible"
    assert "source_permission_prohibited" in result["reason_codes"]
