"""Deterministic NSE universe eligibility calculations.

This module is deliberately pure: callers provide already parsed, source-stamped
records and the official exchange session calendar. It never fetches data.
"""
from __future__ import annotations

from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any, Iterable

STOCK_MIN_AVG_TRADED_VALUE = Decimal("20000000")
ETF_MIN_AVG_TRADED_VALUE = Decimal("5000000")
ETF_MIN_AUM = Decimal("100000000")
ETF_AUM_MAX_AGE_DAYS = 45
RESTRICTED_SURVEILLANCE = {"asm", "gsm", "esm", "other_restriction"}
RESTRICTED_TRADING_MODES = {"trade_to_trade", "call_auction", "suspended"}


def _as_date(value: str | date) -> date:
    if isinstance(value, date):
        return value
    return date.fromisoformat(value)


def _decimal(value: Any) -> Decimal | None:
    if value is None:
        return None
    try:
        result = Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None
    if not result.is_finite() or result < 0:
        return None
    return result


def evaluate_eligibility(
    *,
    instrument: dict[str, Any],
    daily_records: Iterable[dict[str, Any]],
    expected_sessions: Iterable[str | date],
    evaluation_date: str | date,
    source_permission_status: str,
    etf_aum_inr: Any = None,
    etf_aum_as_of_date: str | date | None = None,
    computed_at: str,
    policy_version: str = "1.0.0",
) -> dict[str, Any]:
    """Evaluate one instrument using exactly the approved 20-session policy.

    Unknown, stale, incomplete, restricted or unlicensed inputs fail closed.
    Confirmed zero traded value remains a valid observation in the average.
    """
    eval_date = _as_date(evaluation_date)
    sessions = [_as_date(item) for item in expected_sessions]
    reasons: set[str] = set()
    average: Decimal | None = None
    aum: Decimal | None = _decimal(etf_aum_inr)
    aum_date = _as_date(etf_aum_as_of_date) if etf_aum_as_of_date else None
    instrument_id = instrument.get("instrument_id", "")
    instrument_type = instrument.get("instrument_type")

    if len(sessions) != 20 or len(set(sessions)) != 20 or sessions != sorted(sessions):
        reasons.add("insufficient_sessions")

    if source_permission_status == "unverified":
        reasons.add("source_permission_unverified")
    elif source_permission_status == "prohibited":
        reasons.add("source_permission_prohibited")
    elif source_permission_status != "approved":
        reasons.add("source_permission_unverified")

    if instrument.get("sme_platform") is True:
        reasons.add("sme_listing")
    if instrument.get("listing_status") == "suspended":
        reasons.add("suspended")
    elif instrument.get("listing_status") != "active":
        reasons.add("unknown_instrument_status")
    if instrument.get("surveillance_status") in RESTRICTED_SURVEILLANCE:
        reasons.add("restricted_trading")
    elif instrument.get("surveillance_status") not in {"none", None}:
        reasons.add("unknown_instrument_status")
    if instrument.get("trading_mode") in RESTRICTED_TRADING_MODES:
        reasons.add("restricted_trading")
    elif instrument.get("trading_mode") not in {"normal", None}:
        reasons.add("unknown_instrument_status")

    by_date: dict[date, dict[str, Any]] = {}
    duplicate_dates: set[date] = set()
    for record in daily_records:
        try:
            session_date = _as_date(record["session_date"])
        except (KeyError, TypeError, ValueError):
            reasons.add("invalid_market_data")
            continue
        if session_date in by_date:
            duplicate_dates.add(session_date)
        by_date[session_date] = record

    if duplicate_dates:
        reasons.add("invalid_market_data")

    if len(sessions) == 20:
        if any(session not in by_date for session in sessions):
            reasons.add("missing_session_data")
        values: list[Decimal] = []
        for session in sessions:
            record = by_date.get(session)
            if record is None:
                continue
            if record.get("instrument_id") != instrument_id:
                reasons.add("invalid_market_data")
                continue
            if record.get("quality_status") != "validated":
                reasons.add("invalid_market_data")
                continue
            value = _decimal(record.get("traded_value_inr"))
            if value is None:
                reasons.add("invalid_market_data")
                continue
            values.append(value)
        if len(values) == 20:
            average = sum(values, Decimal("0")) / Decimal("20")

    if instrument_type == "equity":
        threshold = STOCK_MIN_AVG_TRADED_VALUE
        if average is not None and average < threshold:
            reasons.add("below_traded_value_threshold")
    elif instrument_type == "etf":
        threshold = ETF_MIN_AVG_TRADED_VALUE
        if average is not None and average < threshold:
            reasons.add("below_traded_value_threshold")
        if aum is None or aum_date is None:
            reasons.add("stale_or_missing_aum")
        else:
            age = (eval_date - aum_date).days
            if age < 0 or age > ETF_AUM_MAX_AGE_DAYS:
                reasons.add("stale_or_missing_aum")
            if aum < ETF_MIN_AUM:
                reasons.add("below_aum_threshold")
    else:
        threshold = STOCK_MIN_AVG_TRADED_VALUE
        reasons.add("unknown_instrument_status")

    unresolved_reasons = {
        "insufficient_sessions",
        "missing_session_data",
        "stale_market_data",
        "invalid_market_data",
        "stale_or_missing_aum",
        "unknown_instrument_status",
        "source_permission_unverified",
        "source_conflict",
    }
    if reasons:
        status = "unresolved" if reasons & unresolved_reasons else "ineligible"
    else:
        status = "eligible"

    return {
        "schema_version": "1.0.0",
        "instrument_id": instrument_id,
        "evaluation_date": eval_date.isoformat(),
        "status": status,
        "reason_codes": sorted(reasons),
        "liquidity_window": {
            "session_count": len(sessions),
            "start_date": sessions[0].isoformat() if sessions else None,
            "end_date": sessions[-1].isoformat() if sessions else None,
            "session_dates": [item.isoformat() for item in sessions],
        },
        "average_daily_traded_value_inr": float(average) if average is not None else None,
        "threshold_inr": float(threshold),
        "etf_aum_inr": float(aum) if aum is not None else None,
        "etf_aum_as_of_date": aum_date.isoformat() if aum_date else None,
        "source_permission_status": source_permission_status,
        "computed_at": computed_at,
        "policy_version": policy_version,
    }
