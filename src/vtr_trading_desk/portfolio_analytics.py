"""Deterministic, read-only investment portfolio valuation and concentration."""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Mapping, Sequence


class PortfolioError(ValueError):
    pass


@dataclass(frozen=True)
class Holding:
    instrument_id: str
    quantity: Decimal
    asset_class: str
    classification: str = "unclassified"
    sector: str | None = None
    price: Decimal | None = None
    price_timestamp: str | None = None
    price_source: str | None = None
    lookthrough: Mapping[str, Decimal] | None = None  # instrument_id -> weight
    lookthrough_sectors: Mapping[str, Decimal] | None = None


def _decimal(value: object, field: str) -> Decimal:
    if isinstance(value, bool):
        raise PortfolioError(f"{field} must be a finite decimal")
    try:
        result = Decimal(str(value))
    except (InvalidOperation, ValueError):
        raise PortfolioError(f"{field} must be a finite decimal") from None
    if not result.is_finite():
        raise PortfolioError(f"{field} must be a finite decimal")
    return result


def validate_holdings(holdings: Sequence[Holding]) -> None:
    seen: set[str] = set()
    for h in holdings:
        if not h.instrument_id or h.instrument_id in seen:
            raise PortfolioError(f"duplicate or empty instrument_id: {h.instrument_id!r}")
        seen.add(h.instrument_id)
        if _decimal(h.quantity, "quantity") < 0:
            raise PortfolioError("quantity must be non-negative")
        if h.classification not in {"core", "tactical_satellite", "unclassified"}:
            raise PortfolioError(f"invalid owner classification: {h.classification}")
        if h.price is not None and _decimal(h.price, "price") <= 0:
            raise PortfolioError("price must be positive")
        for mapping in (h.lookthrough, h.lookthrough_sectors):
            if mapping is not None and (any(_decimal(w, "weight") < 0 for w in mapping.values())
                                        or sum((_decimal(w, "weight") for w in mapping.values()), Decimal(0)) != Decimal(1)):
                raise PortfolioError("look-through weights must be non-negative and sum to 1")


def value_portfolio(holdings: Sequence[Holding]) -> dict:
    validate_holdings(holdings)
    rows, total, complete = [], Decimal(0), True
    for h in holdings:
        unknown = h.asset_class not in {"equity", "etf", "cash", "fixed_deposit"}
        value = None if h.price is None else h.quantity * h.price
        status = "unresolved" if unknown else ("incomplete" if value is None else "complete")
        if status != "complete":
            complete = False
        else:
            total += value
        rows.append({"instrument_id": h.instrument_id, "asset_class": h.asset_class,
                     "classification": h.classification,
                     "market_value": str(value) if value is not None else None,
                     "status": status, "price_timestamp": h.price_timestamp,
                     "price_source": h.price_source})
    return {"status": "complete" if complete else "incomplete", "authoritative": complete,
            "total_market_value": str(total) if complete else None, "holdings": rows}


def concentration(holdings: Sequence[Holding]) -> dict:
    validate_holdings(holdings)
    direct: dict[str, Decimal] = {}
    sectors: dict[str, Decimal] = {}
    unresolved: list[str] = []
    cash = fd = denominator = Decimal(0)
    for h in holdings:
        mv = None if h.price is None else h.quantity * h.price
        if h.asset_class == "cash":
            cash += mv or Decimal(0); continue
        if h.asset_class == "fixed_deposit":
            fd += mv or Decimal(0); continue
        if mv is None:
            unresolved.append(h.instrument_id); continue
        denominator += mv
        if h.asset_class == "equity":
            direct[h.instrument_id] = direct.get(h.instrument_id, Decimal(0)) + mv
            if h.sector: sectors[h.sector] = sectors.get(h.sector, Decimal(0)) + mv
            else: unresolved.append(h.instrument_id + ":sector")
        elif h.asset_class == "etf":
            if h.lookthrough is None:
                unresolved.append(h.instrument_id + ":lookthrough"); continue
            for name, weight in h.lookthrough.items():
                direct[name] = direct.get(name, Decimal(0)) + mv * weight
            if h.lookthrough_sectors is None:
                unresolved.append(h.instrument_id + ":sector_lookthrough")
            else:
                for sector, weight in h.lookthrough_sectors.items():
                    sectors[sector] = sectors.get(sector, Decimal(0)) + mv * weight
    def items(values, threshold):
        return [{"name": name, "value": str(value),
                 "weight": str(value / denominator) if denominator else None,
                 "review": bool(denominator and value / denominator >= threshold)}
                for name, value in sorted(values.items())]
    return {"denominator": str(denominator), "cash": str(cash), "fixed_deposits": str(fd),
            "single_name": items(direct, Decimal("0.10")), "sectors": items(sectors, Decimal("0.30")),
            "unresolved": unresolved}

