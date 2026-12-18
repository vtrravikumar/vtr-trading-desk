"""Deterministic Investment Desk classification and portfolio analytics.

All values are source inputs. This module never fetches prices or infers missing
classifications. Equity concentration denominator follows the approved mandate:
direct equity plus equity ETFs; cash and other asset classes are excluded.
"""
from __future__ import annotations
from collections import defaultdict
from decimal import Decimal, InvalidOperation
from typing import Any

EQUITY_DENOMINATOR_CLASSES = {"direct_equity", "equity_etf"}
SUPPORTED_ASSET_CLASSES = {
    "direct_equity", "equity_etf", "commodity_etf", "invit_reit",
    "debt_fixed_income", "other", "unknown",
}
OWNER_CLASSES = {"core", "tactical_satellite", "unclassified"}

class PortfolioAnalyticsError(ValueError):
    pass

def _decimal(value: Any, field: str) -> Decimal:
    if value is None:
        raise PortfolioAnalyticsError(f"{field} is missing")
    try:
        result = Decimal(str(value))
    except (InvalidOperation, ValueError) as exc:
        raise PortfolioAnalyticsError(f"{field} is not numeric") from exc
    if not result.is_finite() or result < 0:
        raise PortfolioAnalyticsError(f"{field} must be finite and non-negative")
    return result

def resolve_isin(isin: str, instrument_master: list[dict[str, Any]]) -> dict[str, Any]:
    """Resolve an ISIN only when exactly one active master record matches."""
    if not isinstance(isin, str) or len(isin) != 12:
        return {"status": "unresolved", "reason": "invalid_isin", "instrument": None}
    matches = [item for item in instrument_master if item.get("isin") == isin]
    if len(matches) == 0:
        return {"status": "unresolved", "reason": "unknown_isin", "instrument": None}
    if len(matches) != 1:
        return {"status": "unresolved", "reason": "conflicting_isin_records", "instrument": None}
    item = matches[0]
    if item.get("status") != "active":
        return {"status": "unresolved", "reason": "inactive_or_unknown_instrument", "instrument": None}
    if item.get("asset_class") not in SUPPORTED_ASSET_CLASSES:
        return {"status": "unresolved", "reason": "unknown_asset_class", "instrument": None}
    return {"status": "resolved", "reason": None, "instrument": item}

def _valid_lookthrough(position: dict[str, Any]) -> tuple[bool, list[dict[str, Any]]]:
    constituents = position.get("etf_constituents")
    if not isinstance(constituents, list) or not constituents:
        return False, []
    if position.get("etf_constituents_status") != "complete":
        return False, []
    if not position.get("etf_constituents_as_of"):
        return False, []
    total = Decimal("0")
    clean = []
    for item in constituents:
        try:
            weight = Decimal(str(item["weight"]))
        except (KeyError, InvalidOperation, TypeError, ValueError):
            return False, []
        if not weight.is_finite() or weight < 0 or not item.get("sector"):
            return False, []
        total += weight
        clean.append({"sector": item["sector"], "weight": weight})
    if abs(total - Decimal("1")) > Decimal("0.0001"):
        return False, []
    return True, clean

def build_portfolio_analytics(
    positions: list[dict[str, Any]],
    instrument_master: list[dict[str, Any]],
    *,
    valuation_timestamp: str,
    reconciliation_status: str,
    price_source: str,
    price_status: str = "unverified",
) -> dict[str, Any]:
    """Create a cautious summary from normalized positions and dated master data."""
    if not valuation_timestamp:
        raise PortfolioAnalyticsError("valuation_timestamp is required")
    if reconciliation_status not in {"reconciled", "unreconciled", "partial", "unknown"}:
        raise PortfolioAnalyticsError("invalid reconciliation_status")
    if price_status not in {"official_eod", "indicative", "unverified"}:
        raise PortfolioAnalyticsError("invalid price_status")

    exceptions: list[dict[str, str]] = []
    asset_values: dict[str, Decimal] = defaultdict(Decimal)
    sector_values: dict[str, Decimal] = defaultdict(Decimal)
    name_values: dict[str, Decimal] = defaultdict(Decimal)
    unknown_value = Decimal("0")
    total_value = Decimal("0")
    denominator = Decimal("0")
    unresolved_value = Decimal("0")
    valued_positions = 0
    classified_positions = 0
    concentration_unknown = False
    output_positions = []

    for raw in positions:
        isin = raw.get("isin")
        resolution = resolve_isin(isin, instrument_master)
        instrument = resolution["instrument"]
        record = {
            "isin": isin,
            "instrument_name": raw.get("instrument_name_raw"),
            "resolution_status": resolution["status"],
            "resolution_reason": resolution["reason"],
            "asset_class": "unknown",
            "owner_classification": raw.get("owner_classification", "unclassified"),
            "quantity": raw.get("quantity_current"),
            "market_value_inr": None,
            "sector": None,
            "valuation_status": "unresolved",
        }
        if record["owner_classification"] not in OWNER_CLASSES:
            record["owner_classification"] = "unclassified"
            exceptions.append({"code": "invalid_owner_classification", "isin": str(isin)})
        if instrument is None:
            concentration_unknown = True
            exceptions.append({"code": resolution["reason"] or "unresolved_instrument", "isin": str(isin)})
            output_positions.append(record)
            continue

        asset_class = instrument["asset_class"]
        record["asset_class"] = asset_class
        record["sector"] = instrument.get("sector")
        classified_positions += 1
        try:
            quantity = _decimal(raw.get("quantity_current"), "quantity_current")
            price = _decimal(raw.get("official_eod_price_inr"), "official_eod_price_inr")
        except PortfolioAnalyticsError as exc:
            exceptions.append({"code": "missing_or_invalid_valuation_input", "isin": str(isin), "detail": str(exc)})
            concentration_unknown = concentration_unknown or asset_class in EQUITY_DENOMINATOR_CLASSES
            output_positions.append(record)
            continue
        value = quantity * price
        record["market_value_inr"] = str(value)
        record["valuation_status"] = "valued" if price_status == "official_eod" else "indicative_or_unverified"
        valued_positions += 1
        total_value += value
        asset_values[asset_class] += value
        if asset_class in EQUITY_DENOMINATOR_CLASSES:
            denominator += value
        else:
            unknown_value += value if asset_class == "unknown" else Decimal("0")

        if asset_class == "direct_equity":
            if instrument.get("sector"):
                sector_values[instrument["sector"]] += value
            else:
                concentration_unknown = True
                exceptions.append({"code": "missing_sector_classification", "isin": str(isin)})
            name_values[isin] += value
        elif asset_class == "equity_etf":
            valid, constituents = _valid_lookthrough(raw)
            if not valid:
                concentration_unknown = True
                exceptions.append({"code": "missing_or_incomplete_etf_lookthrough", "isin": str(isin)})
            else:
                for constituent in constituents:
                    sector_values[constituent["sector"]] += value * constituent["weight"]
        output_positions.append(record)

    def pct(value: Decimal) -> str | None:
        if denominator == 0:
            return None
        return str((value / denominator) * Decimal("100"))

    single_name = [
        {"isin": isin, "market_value_inr": str(value), "equity_denominator_pct": pct(value)}
        for isin, value in sorted(name_values.items())
    ]
    sectors = [
        {"sector": sector, "market_value_inr": str(value), "equity_denominator_pct": pct(value)}
        for sector, value in sorted(sector_values.items())
    ]
    return {
        "schema_version": "1.0.0",
        "valuation_timestamp": valuation_timestamp,
        "reconciliation_status": reconciliation_status,
        "price_source": price_source,
        "price_status": price_status,
        "portfolio_market_value_inr": str(total_value),
        "equity_concentration_denominator_inr": str(denominator),
        "asset_class_values_inr": {key: str(value) for key, value in sorted(asset_values.items())},
        "single_name_exposure": single_name,
        "sector_exposure": sectors,
        "coverage": {
            "position_count": len(positions),
            "resolved_position_count": classified_positions,
            "valued_position_count": valued_positions,
            "unresolved_position_count": len(positions) - classified_positions,
            "concentration_status": "incomplete" if concentration_unknown else "calculated",
        },
        "exceptions": exceptions,
        "positions": output_positions,
        "limitations": [
            "Only official_eod prices qualify as authoritative valuation inputs.",
            "Unresolved instruments and missing equity ETF look-through make concentration incomplete.",
            "Commodity ETFs, InvITs/REITs, debt and other assets are reported separately and excluded from the equity concentration denominator.",
            "Owner Core/Tactical classifications are not inferred or changed by this calculation.",
        ],
    }
