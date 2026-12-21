from decimal import Decimal as D
import pytest

from vtr_trading_desk.portfolio_analytics import Holding, PortfolioError, concentration, value_portfolio


def h(name, asset="equity", qty=1, price=100, **kw):
    return Holding(name, D(qty), asset, price=None if price is None else D(price), **kw)


def test_complete_and_incomplete_valuation_keeps_missing_visible_and_provenance():
    result = value_portfolio([h("A", price=10, price_source="NSE", price_timestamp="2026-01-01T10:00:00Z"),
                              h("B", price=None)])
    assert result["status"] == "incomplete" and not result["authoritative"]
    assert result["total_market_value"] is None
    assert result["holdings"][0]["price_source"] == "NSE"
    assert result["holdings"][1]["status"] == "incomplete"
    assert value_portfolio([h("A", price=10)])["total_market_value"] == "10"


def test_unknown_asset_is_unresolved():
    assert value_portfolio([h("X", asset="unknown")])["holdings"][0]["status"] == "unresolved"


def test_etf_lookthrough_combines_exposure_without_adding_twice():
    rows = [h("A", qty=1, price=80, sector="Tech"),
            h("ETF", "etf", 1, 20, lookthrough={"A": D(".5"), "B": D(".5")},
              lookthrough_sectors={"Tech": D(".5"), "Health": D(".5")})]
    result = concentration(rows)
    assert D(result["denominator"]) == 100
    names = {x["name"]: D(x["weight"]) for x in result["single_name"]}
    assert names["A"] == D(".9") and names["B"] == D(".1")
    sectors = {x["name"]: D(x["weight"]) for x in result["sectors"]}
    assert sectors["Tech"] == D(".9")


def test_unknown_etf_lookthrough_is_explicit_and_thresholds_inclusive():
    result = concentration([h("A", price=10, sector="Tech"), h("ETF", "etf", 1, 90)])
    assert result["unresolved"] == ["ETF:lookthrough"]
    assert next(x for x in result["single_name"] if x["name"] == "A")["review"] is True
    sector = concentration([h("A", price=30, sector="Tech"), h("B", price=70, sector="Other")])
    assert next(x for x in sector["sectors"] if x["name"] == "Tech")["review"] is True


def test_cash_and_deposits_excluded_and_reported_separately():
    result = concentration([h("A", price=100), h("cash", "cash", price=50),
                            h("fd", "fixed_deposit", price=25)])
    assert (result["denominator"], result["cash"], result["fixed_deposits"]) == ("100", "50", "25")


def test_owner_classification_validated_and_not_inferred():
    result = value_portfolio([h("A")])
    assert result["holdings"][0]["classification"] == "unclassified"
    assert value_portfolio([h("B", classification="core")])["holdings"][0]["classification"] == "core"
    with pytest.raises(PortfolioError):
        value_portfolio([h("A", classification="automatic")])

