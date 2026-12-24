from decimal import Decimal
import pytest
from vtr_trading_desk.hdfc_holding_statement import HoldingStatementError, parse_holding_statement_text

def sample_text():
    return "\n".join([
        "Holding Statement As on 18-Dec-2026",
        "1 AEQUS LIMITED-EQ INE947N01017 3.00 3.00 0.00 0.00 0.00 0.00 0.00 0.00 0.00 228.40 685.20",
        "2 BHARAT ELECTRONIC-EQ INE263A01024 55.00 55.00 0.00 0.00 0.00 0.00 0.00 0.00 0.00 423.00 23265.00",
        "Total Value (Rs.) of Holdings: 23950.20",
    ])

def test_parses_rows_and_reconciles_total():
    result = parse_holding_statement_text(sample_text(), source_sha256="a" * 64)
    assert result["valuation_date"] == "2026-12-18"
    assert result["summary"]["position_count"] == 2
    assert Decimal(result["summary"]["calculated_total_value_inr"]) == Decimal("23950.20")
    assert result["reconciliation_status"] == "matched_to_statement"
    assert result["positions"][1]["quantity_current"] == "55.00"
    assert result["positions"][0]["instrument_type"] == "unclassified"

def test_mismatch_requires_review():
    result = parse_holding_statement_text(sample_text().replace("23950.20", "99999.00"))
    assert result["reconciliation_status"] == "requires_review"
    assert any(item["code"] == "reported_total_mismatch" for item in result["exceptions"])

def test_personal_identifiers_are_not_retained():
    result = parse_holding_statement_text("Client Name: PRIVATE PERSON\nBO ID: 123456789\n" + sample_text())
    rendered = repr(result)
    assert "PRIVATE PERSON" not in rendered and "123456789" not in rendered

def test_missing_total_fails_closed():
    with pytest.raises(HoldingStatementError):
        parse_holding_statement_text(sample_text().replace("Total Value (Rs.) of Holdings: 23950.20", ""))

def test_unexpected_row_column_count_is_flagged():
    result = parse_holding_statement_text(sample_text().replace("3.00 3.00 0.00", "3.00 3.00"))
    assert result["reconciliation_status"] == "requires_review"
    assert any(item["code"] == "unparsed_holding_row" for item in result["exceptions"])

def test_invalid_source_digest_fails_closed():
    with pytest.raises(HoldingStatementError):
        parse_holding_statement_text(sample_text(), source_sha256="not-a-digest")

def test_duplicate_isins_are_excluded_from_reconciled_positions():
    duplicate = sample_text().replace(
        "2 BHARAT ELECTRONIC-EQ INE263A01024",
        "2 BHARAT ELECTRONIC-EQ INE947N01017",
    )
    result = parse_holding_statement_text(duplicate)
    assert result["reconciliation_status"] == "requires_review"
    assert result["positions"] == []
    assert any(item["code"] == "duplicate_isin" for item in result["exceptions"])

def test_duplicate_serials_missing_rows_and_malformed_numbers_require_review():
    text = sample_text().replace(
        "2 BHARAT ELECTRONIC-EQ INE263A01024",
        "1 BHARAT ELECTRONIC-EQ INE263A01024",
    )
    result = parse_holding_statement_text(text)
    assert result["reconciliation_status"] == "requires_review"
    assert any(item["code"] == "duplicate_source_row" for item in result["exceptions"])
    gap = parse_holding_statement_text(sample_text().replace("1 AEQUS", "2 AEQUS").replace("2 BHARAT", "3 BHARAT"))
    assert any(item["code"] == "missing_source_rows" for item in gap["exceptions"])
    malformed = parse_holding_statement_text(sample_text().replace("228.40", "NaN"))
    assert any(item["code"] == "invalid_numeric_field" for item in malformed["exceptions"])

def test_malformed_date_and_unexpected_format_fail_closed():
    with pytest.raises(HoldingStatementError):
        parse_holding_statement_text(sample_text().replace("18-Dec-2026", "31-Feb-2026"))
    text = "Holding Statement As on 18-Dec-2026\nTotal Value (Rs.) of Holdings: 0"
    result = parse_holding_statement_text(text)
    assert result["reconciliation_status"] == "requires_review"
    assert any(item["code"] == "unexpected_statement_format" for item in result["exceptions"])
