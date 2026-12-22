from pathlib import Path
import sqlite3

import pytest

ROOT = Path(__file__).resolve().parents[1]


def database():
    connection = sqlite3.connect(":memory:")
    connection.execute("PRAGMA foreign_keys = ON")
    connection.executescript((ROOT / "migrations/0001_portfolio_foundation.sql").read_text())
    connection.executescript((ROOT / "migrations/0003_investment_desk_valuation.sql").read_text())
    return connection


def seed_position(db):
    db.execute(
        """INSERT INTO portfolio_snapshots
        (snapshot_id, valuation_date, captured_at, source, total_equity_value,
         completeness_status, exception_count)
        VALUES ('base-snapshot', '2026-12-18', '2026-12-18T12:00:00Z',
                'hdfc_sky', 1000, 'complete', 0)"""
    )
    db.execute(
        """INSERT INTO portfolio_positions
        (position_id, snapshot_id, isin, symbol, quantity, closing_price,
         market_value, valuation_status)
        VALUES ('p1', 'base-snapshot', 'INE263A01024', 'BEL', 2, 500, 1000, 'valued')"""
    )


def test_investment_schema_migrates_and_links_evidence():
    db = database()
    seed_position(db)
    db.execute(
        """INSERT INTO portfolio_imports
        (import_id, source, statement_date, source_sha256, source_filename,
         reported_holding_value, parsed_holding_count, reconciliation_status,
         reconciliation_difference, imported_by, imported_at)
        VALUES ('i1', 'hdfc_sky', '2026-12-18', 'digest', 'statement.pdf',
                1000, 1, 'matched', 0, 'owner@example.test', '2026-12-22T00:00:00Z')"""
    )
    db.execute(
        """INSERT INTO portfolio_price_observations
        (observation_id, isin, symbol, series, price_date, close_price,
         previous_close, source, source_filename, source_sha256, observed_at)
        VALUES ('o1', 'INE263A01024', 'BEL', 'EQ', '2026-12-21', 510,
                500, 'nse_udiff_final_bhavcopy', 'BhavCopy.zip', 'digest',
                '2026-12-21T12:00:00Z')"""
    )
    db.execute(
        """INSERT INTO portfolio_valuations
        (valuation_id, import_id, valuation_date, calculated_at, total_market_value,
         valued_position_count, unresolved_position_count, completeness_status,
         price_source)
        VALUES ('v1', 'i1', '2026-12-21', '2026-12-21T12:01:00Z', 1020,
                1, 0, 'complete', 'nse_udiff_final_bhavcopy')"""
    )
    db.execute(
        """INSERT INTO portfolio_valuation_lines
        (valuation_id, position_id, isin, quantity, close_price, price_date,
         market_value, status)
        VALUES ('v1', 'p1', 'INE263A01024', 2, 510, '2026-12-21', 1020, 'valued')"""
    )
    assert db.execute("SELECT total_market_value FROM portfolio_valuations WHERE valuation_id='v1'").fetchone() == (1020.0,)


@pytest.mark.parametrize("trigger", [
    "portfolio_imports_no_update", "portfolio_imports_no_delete",
    "portfolio_price_observations_no_update", "portfolio_price_observations_no_delete",
    "portfolio_valuations_no_update", "portfolio_valuations_no_delete",
    "portfolio_valuation_lines_no_update", "portfolio_valuation_lines_no_delete",
])
def test_evidence_tables_have_append_only_triggers(trigger):
    db = database()
    row = db.execute(
        "SELECT name FROM sqlite_master WHERE type='trigger' AND name=?", (trigger,)
    ).fetchone()
    assert row == (trigger,)


def test_import_digest_is_idempotent():
    db = database()
    values = ("i1", "hdfc_sky", "2026-12-18", "same-digest", "statement.pdf",
              1000, 1, "matched", 0, "owner", "2026-12-22T00:00:00Z")
    sql = """INSERT INTO portfolio_imports
    (import_id, source, statement_date, source_sha256, source_filename,
     reported_holding_value, parsed_holding_count, reconciliation_status,
     reconciliation_difference, imported_by, imported_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"""
    db.execute(sql, values)
    with pytest.raises(sqlite3.IntegrityError):
        db.execute(sql, ("i2",) + values[1:])
