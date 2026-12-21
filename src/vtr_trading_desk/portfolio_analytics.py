"""Deterministic, read-only investment portfolio valuation and concentration."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from decimal import Decimal, InvalidOperation
import sqlite3
from typing import Mapping, Sequence
from pathlib import Path
from typing import Protocol
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")
_ASSET_CLASSES = {"equity", "etf", "cash", "fixed_deposit"}


class PortfolioError(ValueError):
    """Invalid portfolio input."""


@dataclass(frozen=True)
class NSEIndustryClassification:
    macro_economic_sector: str
    sector: str
    industry: str
    basic_industry: str
    source: str
    effective_date: date
    version: str

    def validate(self) -> None:
        if not isinstance(self.effective_date, date) or isinstance(self.effective_date, datetime):
            raise PortfolioError("classification effective_date must be a calendar date")
        if not all(isinstance(x, str) and x.strip() for x in (
            self.macro_economic_sector, self.sector, self.industry,
            self.basic_industry, self.source, self.version,
        )):
            raise PortfolioError("all four NSE classification levels and provenance are required")


class ClassificationHistoryRepository(Protocol):
    """Durable classification history boundary used by investment analytics."""
    def add(self, instrument_id: str, classification: NSEIndustryClassification) -> None:
        ...

    def at(self, instrument_id: str, as_of: date) -> NSEIndustryClassification | None:
        ...


class SQLiteClassificationHistoryRepository:
    """SQLite-backed append-only storage, matching the existing strategy registry pattern.

    Use a private, access-controlled database path. Cloudflare D1 integration can
    implement the repository protocol without changing classification calculations.
    """
    def __init__(self, database: str | Path):
        self.database = str(database)
        if self.database == ":memory:":
            raise PortfolioError("classification history requires a durable SQLite file")
        with self._connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS nse_classification_history (
                    instrument_id TEXT NOT NULL,
                    effective_date TEXT NOT NULL,
                    macro_economic_sector TEXT NOT NULL,
                    sector TEXT NOT NULL,
                    industry TEXT NOT NULL,
                    basic_industry TEXT NOT NULL,
                    source TEXT NOT NULL,
                    version TEXT NOT NULL,
                    PRIMARY KEY (instrument_id, effective_date),
                    UNIQUE (instrument_id, version)
                );
                CREATE TRIGGER IF NOT EXISTS nse_classification_no_update
                BEFORE UPDATE ON nse_classification_history
                BEGIN SELECT RAISE(ABORT, 'classification history is append-only'); END;
                CREATE TRIGGER IF NOT EXISTS nse_classification_no_delete
                BEFORE DELETE ON nse_classification_history
                BEGIN SELECT RAISE(ABORT, 'classification history is append-only'); END;
            """)

    def _connect(self) -> sqlite3.Connection:
        db = sqlite3.connect(self.database)
        db.row_factory = sqlite3.Row
        return db

    def add(self, instrument_id: str, classification: NSEIndustryClassification) -> None:
        classification.validate()
        if not isinstance(instrument_id, str) or not instrument_id.strip():
            raise PortfolioError("classification instrument_id is required")
        with self._connect() as db:
            db.execute("BEGIN IMMEDIATE")
            latest = db.execute(
                "SELECT MAX(effective_date) AS latest FROM nse_classification_history WHERE instrument_id=?",
                (instrument_id,),
            ).fetchone()["latest"]
            effective = classification.effective_date.isoformat()
            if latest and effective < latest:
                raise PortfolioError("retroactive classification overwrite is not allowed")
            try:
                db.execute(
                    """INSERT INTO nse_classification_history
                       (instrument_id,effective_date,macro_economic_sector,sector,industry,
                        basic_industry,source,version) VALUES (?,?,?,?,?,?,?,?)""",
                    (instrument_id, effective, classification.macro_economic_sector,
                     classification.sector, classification.industry, classification.basic_industry,
                     classification.source, classification.version),
                )
            except sqlite3.IntegrityError as exc:
                raise PortfolioError("duplicate classification effective date or version") from exc

    def at(self, instrument_id: str, as_of: date) -> NSEIndustryClassification | None:
        with self._connect() as db:
            row = db.execute(
                """SELECT * FROM nse_classification_history
                   WHERE instrument_id=? AND effective_date<=?
                   ORDER BY effective_date DESC LIMIT 1""",
                (instrument_id, as_of.isoformat()),
            ).fetchone()
        if row is None:
            return None
        return NSEIndustryClassification(
            row["macro_economic_sector"], row["sector"], row["industry"],
            row["basic_industry"], row["source"], date.fromisoformat(row["effective_date"]),
            row["version"],
        )


ClassificationHistory = SQLiteClassificationHistoryRepository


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
    lookthrough: Mapping[str, Decimal] | None = None
    lookthrough_sectors: Mapping[str, Decimal] | None = None
    macro_economic_sector: str | None = None
    industry: str | None = None
    basic_industry: str | None = None
    classification_source: str | None = None
    classification_effective_date: date | None = None
    classification_version: str | None = None
    nse_classification: NSEIndustryClassification | None = None
    lookthrough_classifications: Mapping[str, NSEIndustryClassification] | None = None
    price_kind: str | None = None  # intraday or official_close
    valuation_date: date | None = None
    sector_source: str | None = None
    sector_effective_date: date | None = None
    sector_version: str | None = None
    lookthrough_sector_source: str | None = None
    lookthrough_sector_effective_date: date | None = None
    lookthrough_sector_version: str | None = None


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


def _parse_timestamp(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        result = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return result if result.tzinfo is not None else None


def validate_price(h: Holding, *, now: datetime, current_trading_date: date,
                   session_is_trading_day: bool) -> tuple[bool, str]:
    """Derive price freshness from timestamp/source/type; never trusts a status flag."""
    if h.price is None:
        return False, "missing"
    if _decimal(h.price, "price") <= 0:
        return False, "invalid"
    if (not isinstance(h.price_source, str) or not h.price_source.strip()
            or not isinstance(h.price_kind, str) or h.price_kind not in {"intraday", "official_close"}):
        return False, "unverified_provenance"
    timestamp = _parse_timestamp(h.price_timestamp)
    if timestamp is None or now.tzinfo is None:
        return False, "invalid_timestamp"
    if timestamp > now:
        return False, "future_timestamp"
    if h.valuation_date != current_trading_date:
        return False, "wrong_valuation_date"
    if not isinstance(session_is_trading_day, bool):
        return False, "invalid_session_calendar"
    if not session_is_trading_day:
        return False, "non_trading_session"
    if h.price_kind == "official_close":
        source = h.price_source.strip().casefold().replace("-", "_").replace(" ", "_")
        official_source = source in {"nse_official_close", "nse_cm_udiff_bhavcopy_final"}
        local_timestamp = timestamp.astimezone(IST)
        if not official_source:
            return False, "unverified_close_source"
        if local_timestamp.date() != current_trading_date:
            return False, "stale_close"
        if local_timestamp.time().replace(tzinfo=None) < time(15, 30):
            return False, "pre_close_observation"
        return True, "verified_official_close"
    local = now.astimezone(IST)
    # The approved calendar supplies the session flag. This module never infers holidays.
    in_session = time(9, 15) <= local.time().replace(tzinfo=None) <= time(15, 30)
    if not in_session:
        return False, "outside_market_hours"
    age = now.astimezone(timestamp.tzinfo) - timestamp
    if age > timedelta(minutes=15):
        return False, "stale_intraday"
    return True, "fresh_intraday"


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
            if mapping is not None:
                weights = [_decimal(w, "weight") for w in mapping.values()]
                if any(w < 0 for w in weights) or sum(weights, Decimal(0)) > 1:
                    raise PortfolioError("look-through weights must be non-negative and sum to at most 1")


def _valid_values(holdings, now: datetime, current_trading_date: date, session_is_trading_day: bool):
    values, freshness = {}, {}
    for h in holdings:
        known_asset = h.asset_class in _ASSET_CLASSES
        ok, status = validate_price(h, now=now, current_trading_date=current_trading_date,
                                    session_is_trading_day=session_is_trading_day)
        if not known_asset:
            ok, status = False, "unknown_asset_class"
        values[h.instrument_id] = h.quantity * h.price if ok and h.price is not None else None
        freshness[h.instrument_id] = status
    return values, freshness


def value_portfolio(holdings: Sequence[Holding], *, now: datetime,
                    current_trading_date: date, session_is_trading_day: bool) -> dict:
    validate_holdings(holdings)
    values, freshness = _valid_values(holdings, now, current_trading_date, session_is_trading_day)
    rows, total, statuses = [], Decimal(0), set()
    for h in holdings:
        value = values[h.instrument_id]
        status = "complete" if value is not None else ("unresolved" if freshness[h.instrument_id] == "unknown_asset_class" else "incomplete")
        statuses.add(status)
        if value is not None:
            total += value
        rows.append({"instrument_id": h.instrument_id, "asset_class": h.asset_class,
                     "classification": h.classification,
                     "market_value": str(value) if value is not None else None,
                     "status": status, "price_timestamp": h.price_timestamp,
                     "price_source": h.price_source, "valuation_date": h.valuation_date.isoformat() if h.valuation_date else None,
                     "freshness_status": freshness[h.instrument_id],
                     "nse_classification": ({
                         "macro_economic_sector": h.nse_classification.macro_economic_sector,
                         "sector": h.nse_classification.sector, "industry": h.nse_classification.industry,
                         "basic_industry": h.nse_classification.basic_industry,
                         "source": h.nse_classification.source,
                         "effective_date": h.nse_classification.effective_date.isoformat(),
                         "version": h.nse_classification.version,
                     } if h.nse_classification else None)})
    result_status = "unresolved" if "unresolved" in statuses else ("incomplete" if "incomplete" in statuses else "complete")
    return {"status": result_status, "authoritative": result_status == "complete",
            "total_market_value": str(total) if result_status == "complete" else None, "holdings": rows}


def concentration(holdings: Sequence[Holding], *, now: datetime,
                  current_trading_date: date, session_is_trading_day: bool) -> dict:
    validate_holdings(holdings)
    values, freshness = _valid_values(holdings, now, current_trading_date, session_is_trading_day)
    direct: dict[str, Decimal] = {}
    sectors: dict[str, Decimal] = {}
    unresolved: list[str] = []
    cash = fd = denominator = Decimal(0)
    incomplete = False
    for h in holdings:
        mv = values[h.instrument_id]
        if h.asset_class == "cash":
            if mv is None: incomplete = True; unresolved.append(h.instrument_id + ":price")
            else: cash += mv
            continue
        if h.asset_class == "fixed_deposit":
            if mv is None: incomplete = True; unresolved.append(h.instrument_id + ":price")
            else: fd += mv
            continue
        if h.asset_class not in {"equity", "etf"}:
            incomplete = True; unresolved.append(h.instrument_id + ":asset_class"); continue
        if mv is None:
            incomplete = True; unresolved.append(h.instrument_id + ":price"); continue
        denominator += mv
        if h.asset_class == "equity":
            direct[h.instrument_id] = direct.get(h.instrument_id, Decimal(0)) + mv
            cls = h.nse_classification
            if cls:
                cls.validate()
            sector = cls.sector if cls and cls.effective_date <= current_trading_date else None
            if sector:
                sectors[sector] = sectors.get(sector, Decimal(0)) + mv
            else:
                unresolved.append(h.instrument_id + ":sector"); incomplete = True
        else:
            if h.lookthrough is None:
                unresolved.append(h.instrument_id + ":lookthrough"); incomplete = True
            else:
                for name, weight in h.lookthrough.items():
                    direct[name] = direct.get(name, Decimal(0)) + mv * weight
                if sum(h.lookthrough.values(), Decimal(0)) < 1:
                    unresolved.append(h.instrument_id + ":lookthrough_remainder"); incomplete = True
            mapped = h.lookthrough_sectors
            classifications_complete = False
            if h.lookthrough is not None and h.lookthrough_classifications is not None:
                classified: dict[str, Decimal] = {}
                classifications_complete = True
                for name, weight in h.lookthrough.items():
                    cls = h.lookthrough_classifications.get(name)
                    if cls:
                        cls.validate()
                        if cls.effective_date <= current_trading_date:
                            classified[cls.sector] = classified.get(cls.sector, Decimal(0)) + weight
                        else:
                            classifications_complete = False
                    else:
                        classifications_complete = False
                if classifications_complete:
                    mapped = classified
            if (mapped is None or not h.lookthrough_sector_source
                    or not h.lookthrough_sector_effective_date or not h.lookthrough_sector_version
                    or h.lookthrough_sector_effective_date > current_trading_date) and not classifications_complete:
                unresolved.append(h.instrument_id + ":sector_lookthrough"); incomplete = True
            else:
                for sector, weight in mapped.items():
                    sectors[sector] = sectors.get(sector, Decimal(0)) + mv * weight
                if sum(mapped.values(), Decimal(0)) < 1:
                    unresolved.append(h.instrument_id + ":sector_lookthrough_remainder"); incomplete = True
    unresolved_data = any(not x.endswith(":price") for x in unresolved)
    status = "unresolved" if unresolved_data else ("incomplete" if incomplete else "complete")
    authoritative = status == "complete"
    def items(mapping, threshold):
        return [{"name": name, "value": str(value),
                 "weight": str(value / denominator) if denominator else None,
                 "review": (bool(denominator and value / denominator >= threshold)
                            if authoritative else None)}
                for name, value in sorted(mapping.items())]
    return {"status": status, "authoritative": authoritative,
            "denominator": str(denominator) if authoritative else None,
            "known_denominator": str(denominator), "cash": str(cash), "fixed_deposits": str(fd),
            "single_name": items(direct, Decimal("0.10")), "sectors": items(sectors, Decimal("0.30")),
            "unresolved": unresolved, "threshold_semantics": "review_alert_only"}
