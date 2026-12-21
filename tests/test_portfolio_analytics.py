from datetime import date, datetime, timezone
from decimal import Decimal as D
from tempfile import TemporaryDirectory
import pytest

from vtr_trading_desk.portfolio_analytics import (
    ClassificationHistory, Holding, NSEIndustryClassification, PortfolioError,
    concentration, validate_price, value_portfolio,
)

TODAY = date(2026, 12, 21)
NOW = datetime(2026, 12, 21, 5, 0, tzinfo=timezone.utc)  # 10:30 IST, weekday
AFTER_CLOSE = datetime(2026, 12, 21, 11, 0, tzinfo=timezone.utc)  # 16:30 IST
CLASS_META = dict(sector_source="NSE Indices", sector_effective_date=TODAY, sector_version="v1")
ETF_META = dict(lookthrough_sector_source="NSE Indices", lookthrough_sector_effective_date=TODAY,
                lookthrough_sector_version="v1")


def h(name, asset="equity", qty=1, price=100, **kw):
    values = dict(price_source="fixture", price_timestamp="2026-12-21T10:25:00+05:30",
                  price_kind="intraday", valuation_date=TODAY)
    values.update(kw)
    sector = values.pop("sector", None)
    if sector is not None and "nse_classification" not in values:
        values["nse_classification"] = NSEIndustryClassification(
            "Macro", sector, "Industry", "Basic Industry", "NSE Indices", TODAY, "fixture-v1")
    return Holding(name, D(qty), asset, price=None if price is None else D(price), **values)


def value(rows):
    with TemporaryDirectory() as directory:
        repository = _seed_repository(rows, directory)
        return value_portfolio(rows, now=NOW, current_trading_date=TODAY,
                               session_is_trading_day=True, classification_repository=repository)


def conc(rows):
    with TemporaryDirectory() as directory:
        repository = _seed_repository(rows, directory)
        return concentration(rows, now=NOW, current_trading_date=TODAY,
                             session_is_trading_day=True, classification_repository=repository)


def _seed_repository(rows, directory):
    repository = ClassificationHistory(f"{directory}/history.sqlite")
    seen = set()
    for holding in rows:
        records = {}
        if holding.nse_classification:
            records[holding.instrument_id] = holding.nse_classification
        records.update(holding.lookthrough_classifications or {})
        for instrument_id, record in records.items():
            key = (instrument_id, record.effective_date, record.version)
            if key not in seen:
                repository.add(instrument_id, record)
                seen.add(key)
    return repository


def vp(holding, now=NOW, session=True):
    return validate_price(holding, now=now, current_trading_date=TODAY,
                          session_is_trading_day=session)


def test_complete_incomplete_and_missing_price_never_authoritative():
    complete = value([h("A", price=10)])
    assert complete["status"] == "complete" and complete["total_market_value"] == "10"
    result = value([h("A", price=10), h("B", price=None)])
    assert result["status"] == "incomplete" and not result["authoritative"]
    assert result["total_market_value"] is None and result["holdings"][1]["freshness_status"] == "missing"
    assert result["holdings"][0]["price_source"] == "fixture"


def test_stale_bad_and_missing_provenance_prices_fail_closed():
    assert vp(h("edge", price_timestamp="2026-12-21T10:15:00+05:30")) == (True, "fresh_intraday")
    stale = h("A", price_timestamp="2026-12-21T10:14:00+05:30")
    assert vp(stale) == (False, "stale_intraday")
    bad = h("A", price_source=None)
    assert not vp(bad)[0]
    outside = datetime(2026, 12, 21, 10, 1, tzinfo=timezone.utc)
    assert vp(h("A"), now=outside)[1] == "outside_market_hours"
    assert value([stale])["authoritative"] is False
    future = h("future", price_timestamp="2026-12-21T10:31:00+05:30")
    assert vp(future)[1] == "future_timestamp"
    incomplete_concentration = conc([h("A", price=100, price_timestamp="2026-12-21T10:14:00+05:30",
                                       sector="Tech", **CLASS_META), h("B", price=90, sector="Health", **CLASS_META)])
    assert incomplete_concentration["status"] == "incomplete"
    assert all(item["review"] is None for item in incomplete_concentration["single_name"])


def test_close_must_match_session_and_timestamp_is_not_caller_status():
    holding = h("A", price_kind="official_close", price_source="nse_official_close",
                price_timestamp="2026-12-20T15:30:00+05:30")
    assert vp(holding, now=AFTER_CLOSE) == (False, "stale_close")
    good = h("A", price_kind="official_close", price_source="nse_official_close",
             price_timestamp="2026-12-21T15:30:00+05:30")
    assert vp(good, now=datetime(2026, 12, 21, 11, 0, tzinfo=timezone.utc)) == (
        True, "verified_official_close")


def test_official_close_session_boundary_timezone_and_source_validation():
    before = h("A", price_kind="official_close", price_source="nse_official_close",
               price_timestamp="2026-12-21T15:29:59+05:30")
    assert vp(before, now=AFTER_CLOSE) == (False, "pre_close_observation")
    boundary = h("A", price_kind="official_close", price_source="NSE CM-UDiFF Bhavcopy Final",
                 price_timestamp="2026-12-21T10:00:00Z")
    exact_evaluation = datetime(2026, 12, 21, 10, 0, tzinfo=timezone.utc)
    assert vp(boundary, now=exact_evaluation) == (
        True, "verified_official_close")
    after = h("A", price_kind="official_close", price_source="nse_official_close",
              price_timestamp="2026-12-21T15:31:00+05:30")
    assert vp(after, now=AFTER_CLOSE)[0]
    incorrect_label = h("A", price_kind="official_close", price_source="broker_indicative",
                        price_timestamp="2026-12-21T15:30:00+05:30")
    assert vp(incorrect_label, now=AFTER_CLOSE) == (
        False, "unverified_close_source")
    missing = h("A", price_kind="official_close", price_source=None,
                price_timestamp="2026-12-21T15:30:00+05:30")
    assert vp(missing, now=AFTER_CLOSE)[0] is False
    # A US daylight-time offset still represents the same instant as 15:30 IST.
    summer_close = h("A", price_kind="official_close", price_source="nse_official_close",
                     valuation_date=date(2026, 7, 21), price_timestamp="2026-07-21T06:00:00-04:00")
    assert validate_price(summer_close, now=datetime(2026, 7, 21, 10, 0, tzinfo=timezone.utc),
                          current_trading_date=date(2026, 7, 21),
                          session_is_trading_day=True) == (True, "verified_official_close")


def test_official_close_future_and_valuation_date_mismatch_rejected():
    future = h("A", price_kind="official_close", price_source="nse_official_close",
               price_timestamp="2026-12-21T16:31:00+05:30")
    assert vp(future, now=AFTER_CLOSE)[1] == "future_timestamp"
    wrong_day = h("A", price_kind="official_close", price_source="nse_official_close",
                  valuation_date=date(2026, 12, 20), price_timestamp="2026-12-21T15:30:00+05:30")
    assert vp(wrong_day, now=AFTER_CLOSE)[1] == "wrong_valuation_date"
    assert vp(h("holiday"), now=AFTER_CLOSE, session=False)[1] == "non_trading_session"
    before_close_evaluation = h("A", price_kind="official_close", price_source="nse_official_close",
                                price_timestamp="2026-12-21T15:30:00+05:30")
    assert vp(before_close_evaluation,
              now=datetime(2026, 12, 21, 9, 59, tzinfo=timezone.utc))[1] == "evaluation_before_close"


def test_unknown_asset_unresolved_and_unknown_classification_visible():
    result = value([h("X", asset="mystery")])
    assert result["status"] == "unresolved" and not result["authoritative"]
    c = conc([h("A", asset="mystery")])
    assert c["status"] == "unresolved" and "A:asset_class" in c["unresolved"]


def test_etf_complete_exposure_combines_direct_and_multiple_funds_without_double_counting():
    tech = NSEIndustryClassification("Macro", "Tech", "Software", "Apps",
                                     "NSE Indices", TODAY, "fixture-v1")
    health = NSEIndustryClassification("Macro", "Health", "Care", "Services",
                                       "NSE Indices", TODAY, "fixture-health")
    rows = [h("A", qty=1, price=80, nse_classification=tech),
            h("E1", "etf", 1, 10, lookthrough={"A": D(1)},
              lookthrough_classifications={"A": tech}),
            h("E2", "etf", 1, 10, lookthrough={"A": D(".5"), "B": D(".5")},
              lookthrough_classifications={"A": tech, "B": health})]
    r = conc(rows)
    assert r["status"] == "complete" and r["authoritative"] and r["denominator"] == "100"
    names = {x["name"]: D(x["value"]) for x in r["single_name"]}
    assert names == {"A": D(95), "B": D(5)}
    sectors = {x["name"]: D(x["value"]) for x in r["sectors"]}
    assert sectors == {"Health": D(5), "Tech": D(95)}
    assert r["threshold_semantics"] == "review_alert_only"


def test_unknown_or_partial_etf_lookthrough_preserves_known_exposure_but_suppresses_totals():
    r = conc([h("A", price=10, sector="Tech", **CLASS_META),
              h("E", "etf", 1, 90, lookthrough={"A": D(".4")})])
    assert r["status"] == "unresolved" and not r["authoritative"] and r["denominator"] is None
    assert r["known_denominator"] == "100"
    assert "E:lookthrough_remainder" in r["unresolved"]
    assert "E:sector_lookthrough_remainder" in r["unresolved"]
    assert next(x for x in r["single_name"] if x["name"] == "A")["value"] == "46.0"


def test_etf_sector_is_derived_from_versioned_four_level_nse_classifications():
    tech = NSEIndustryClassification("Macro", "IT", "Software", "Application Software",
                                     "NSE Indices", TODAY, "2026-12")
    bank = NSEIndustryClassification("Macro", "Financial Services", "Banks", "Private Banks",
                                     "NSE Indices", TODAY, "2026-12")
    r = conc([h("ETF", "etf", 1, 100, lookthrough={"A": D(".6"), "B": D(".4")},
                lookthrough_classifications={"A": tech, "B": bank})])
    assert r["status"] == "complete"
    assert {x["name"]: x["value"] for x in r["sectors"]} == {"Financial Services": "40.0", "IT": "60.0"}


def test_sector_missing_metadata_is_unresolved_and_thresholds_are_inclusive():
    result = conc([h("A", price=30), h("B", price=70, sector="Other", **CLASS_META)])
    assert result["status"] == "unresolved"
    assert "A:sector" in result["unresolved"]
    sectors = {x["name"]: x for x in result["sectors"]}
    assert sectors["Other"]["review"] is None
    full = conc([h("A", price=30, sector="Tech", **CLASS_META),
                 h("B", price=70, sector="Other", **CLASS_META)])
    assert next(x for x in full["sectors"] if x["name"] == "Tech")["review"] is True
    name = conc([h("A", price=10, sector="Tech", **CLASS_META),
                 h("B", price=90, sector="Other", **CLASS_META)])
    assert next(x for x in name["single_name"] if x["name"] == "A")["review"] is True


def test_cash_fixed_deposit_zero_and_empty_portfolio():
    r = conc([h("A", price=100), h("cash", "cash", price=50), h("fd", "fixed_deposit", price=25)])
    assert r["known_denominator"] == "100" and r["cash"] == "50" and r["fixed_deposits"] == "25"
    assert conc([])["status"] == "complete" and conc([])["known_denominator"] == "0"
    zero = conc([h("A", qty=0, price=10, sector="Tech", **CLASS_META)])
    assert zero["status"] == "complete" and zero["denominator"] == "0"


def test_classification_history_persists_reload_and_applies_prospectively(tmp_path):
    history = ClassificationHistory(tmp_path / "classification.db")
    v1 = NSEIndustryClassification("A", "Old", "I1", "B1", "NSE Indices", date(2025, 1, 1), "2025")
    v2 = NSEIndustryClassification("A", "New", "I2", "B2", "NSE Indices", date(2026, 1, 1), "2026")
    history.add("X", v1); history.add("X", v2)
    assert history.at("X", date(2025, 12, 1)) == v1
    assert history.at("X", date(2026, 12, 1)) == v2
    reloaded = ClassificationHistory(tmp_path / "classification.db")
    assert reloaded.at("X", date(2025, 12, 1)) == v1
    assert reloaded.at("X", date(2026, 12, 1)) == v2
    with pytest.raises(PortfolioError):
        history.add("X", NSEIndustryClassification("A", "Replacement", "I", "B",
                                                   "NSE Indices", date(2026, 1, 1), "2026"))
    with pytest.raises(PortfolioError):
        history.add("X", NSEIndustryClassification("A", "Retroactive", "I", "B",
                                                   "NSE Indices", date(2025, 6, 1), "2025b"))
    holding = h("X", price=10, nse_classification=v1)
    historical_value = value([holding])
    assert historical_value["holdings"][0]["nse_classification"]["basic_industry"] == "B1"


def test_analytics_use_repository_lookup_instead_of_caller_classification(tmp_path):
    repository = ClassificationHistory(tmp_path / "source-of-truth.sqlite")
    old = NSEIndustryClassification("Macro", "Old Sector", "Old Industry", "Old Basic",
                                    "NSE Indices", date(2025, 1, 1), "v1")
    current = NSEIndustryClassification("Macro", "Current Sector", "Industry", "Basic",
                                        "NSE Indices", date(2026, 1, 1), "v2")
    repository.add("A", old)
    repository.add("A", current)
    holding = h("A", price=100, sector="Caller Sector")
    result = concentration([holding], now=NOW, current_trading_date=TODAY,
                           session_is_trading_day=True, classification_repository=repository)
    assert [x["name"] for x in result["sectors"]] == ["Current Sector"]
    valuation = value_portfolio([holding], now=NOW, current_trading_date=TODAY,
                                session_is_trading_day=True, classification_repository=repository)
    assert valuation["holdings"][0]["nse_classification"]["version"] == "v2"


def test_caller_classification_without_repository_record_remains_unresolved(tmp_path):
    repository = ClassificationHistory(tmp_path / "empty.sqlite")
    holding = h("A", price=100, sector="Invented Caller Sector")
    result = concentration([holding], now=NOW, current_trading_date=TODAY,
                           session_is_trading_day=True, classification_repository=repository)
    assert result["status"] == "unresolved"
    assert result["sectors"] == []


def test_owner_classification_and_bad_values():
    assert value([h("A")])["holdings"][0]["classification"] == "unclassified"
    assert value([h("B", classification="core")])["holdings"][0]["classification"] == "core"
    with pytest.raises(PortfolioError):
        value([h("A", classification="automatic")])
    with pytest.raises(PortfolioError):
        value([h("A", qty=-1)])
    with pytest.raises(PortfolioError):
        conc([h("A", lookthrough={"X": D("1.1")})])
