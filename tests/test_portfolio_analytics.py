from vtr_trading_desk.portfolio_analytics import build_portfolio_analytics, resolve_isin

def master():
    return [
        {"isin":"INE000A01001","symbol":"SAMPLE","asset_class":"direct_equity","sector":"IT","status":"active"},
        {"isin":"INE000A01002","symbol":"EQETF","asset_class":"equity_etf","status":"active"},
        {"isin":"INE000A01003","symbol":"GOLDETF","asset_class":"commodity_etf","status":"active"},
        {"isin":"INE000A01004","symbol":"INVIT","asset_class":"invit_reit","status":"active"},
    ]

def test_isin_resolution_requires_unique_active_record():
    assert resolve_isin("INE000A01001", master())["status"] == "resolved"
    assert resolve_isin("INE999A01099", master())["reason"] == "unknown_isin"
    duplicate = master() + [master()[0]]
    assert resolve_isin("INE000A01001", duplicate)["reason"] == "conflicting_isin_records"

def test_equity_concentration_denominator_excludes_commodity_and_invit():
    positions = [
        {"isin":"INE000A01001","quantity_current":"10","official_eod_price_inr":"100"},
        {"isin":"INE000A01002","quantity_current":"5","official_eod_price_inr":"200",
         "etf_constituents_status":"complete","etf_constituents_as_of":"2026-12-17",
         "etf_constituents":[{"sector":"IT","weight":"0.6"},{"sector":"Banking","weight":"0.4"}]},
        {"isin":"INE000A01003","quantity_current":"2","official_eod_price_inr":"50"},
        {"isin":"INE000A01004","quantity_current":"1","official_eod_price_inr":"1000"},
    ]
    result = build_portfolio_analytics(positions, master(), valuation_timestamp="2026-12-18T15:45:00+05:30",
        reconciliation_status="reconciled", price_source="synthetic", price_status="official_eod")
    assert result["equity_concentration_denominator_inr"] == "2000"
    assert result["portfolio_market_value_inr"] == "2600"
    sectors = {x["sector"]: x["market_value_inr"] for x in result["sector_exposure"]}
    assert sectors == {"Banking":"400.0","IT":"1600.0"}
    assert result["coverage"]["concentration_status"] == "calculated"

def test_missing_etf_lookthrough_makes_concentration_incomplete():
    positions = [{"isin":"INE000A01002","quantity_current":"5","official_eod_price_inr":"200"}]
    result = build_portfolio_analytics(positions, master(), valuation_timestamp="2026-12-18T15:45:00+05:30",
        reconciliation_status="unreconciled", price_source="statement", price_status="unverified")
    assert result["equity_concentration_denominator_inr"] == "1000"
    assert result["coverage"]["concentration_status"] == "incomplete"
    assert any(x["code"] == "missing_or_incomplete_etf_lookthrough" for x in result["exceptions"])

def test_unknown_isin_and_missing_price_are_not_zero_filled():
    positions = [
        {"isin":"INE999A01099","quantity_current":"1","official_eod_price_inr":"100"},
        {"isin":"INE000A01001","quantity_current":"10"},
    ]
    result = build_portfolio_analytics(positions, master(), valuation_timestamp="2026-12-18T15:45:00+05:30",
        reconciliation_status="partial", price_source="none", price_status="unverified")
    assert result["coverage"]["unresolved_position_count"] == 1
    assert result["coverage"]["concentration_status"] == "incomplete"
    assert result["portfolio_market_value_inr"] == "0"
    assert result["coverage"]["valued_position_count"] == 0

def test_core_tactical_classification_is_not_inferred():
    positions = [{"isin":"INE000A01001","quantity_current":"1","official_eod_price_inr":"100"}]
    result = build_portfolio_analytics(positions, master(), valuation_timestamp="2026-12-18T15:45:00+05:30",
        reconciliation_status="reconciled", price_source="synthetic", price_status="indicative")
    assert result["positions"][0]["owner_classification"] == "unclassified"
