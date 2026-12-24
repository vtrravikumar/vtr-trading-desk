from pathlib import Path
import sqlite3

import pytest

ROOT = Path(__file__).resolve().parents[1]


def database():
    connection = sqlite3.connect(":memory:")
    connection.execute("PRAGMA foreign_keys = ON")
    connection.executescript((ROOT / "migrations/0001_portfolio_foundation.sql").read_text())
    connection.executescript((ROOT / "migrations/0003_investment_desk_valuation.sql").read_text())
    connection.executescript((ROOT / "migrations/0004_portfolio_instrument_names.sql").read_text())
    connection.executescript((ROOT / "migrations/0005_portfolio_cost_basis_observations.sql").read_text())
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



def test_cost_basis_and_provider_values_keep_ai_provenance_separate():
    db = database()
    seed_position(db)
    db.execute(
        """INSERT INTO portfolio_source_artifacts
        (artifact_id, provider_id, source_type, source_sha256, source_filename,
         captured_at, ingested_at, provenance)
        VALUES ('a1', 'hdfc_sky', 'ai_analysis_csv', 'csv-digest',
                'portfolio-analysis.csv', NULL, '2026-12-23T12:00:00Z',
                'provider_ai_analysis')"""
    )
    db.execute(
        """INSERT INTO portfolio_cost_basis_observations
        (observation_id, artifact_id, snapshot_id, position_id, average_cost,
         estimated_invested_value, provenance, confidence, observed_at)
        VALUES ('cb1', 'a1', 'base-snapshot', 'p1', 450, 900,
                'provider_ai_analysis', 'unverified', NULL)"""
    )
    db.execute(
        """INSERT INTO portfolio_provider_value_observations
        (observation_id, artifact_id, snapshot_id, position_id, last_traded_price,
         reported_current_value, reported_pnl, reported_pnl_percent, provenance)
        VALUES ('pv1', 'a1', 'base-snapshot', 'p1', 510, 1020, 120, 13.33,
                'provider_ai_analysis')"""
    )
    assert db.execute(
        "SELECT average_cost, estimated_invested_value, provenance FROM portfolio_cost_basis_observations"
    ).fetchone() == (450.0, 900.0, "provider_ai_analysis")
    assert db.execute(
        "SELECT last_traded_price, reported_current_value FROM portfolio_provider_value_observations"
    ).fetchone() == (510.0, 1020.0)
    # AI CSV observations do not overwrite statement-backed position valuation.
    assert db.execute(
        "SELECT closing_price, market_value FROM portfolio_positions WHERE position_id='p1'"
    ).fetchone() == (500.0, 1000.0)


def test_source_artifact_digest_is_idempotent():
    db = database()
    sql = """INSERT INTO portfolio_source_artifacts
    (artifact_id, provider_id, source_type, source_sha256, source_filename,
     ingested_at, provenance)
    VALUES (?, 'hdfc_sky', 'ai_analysis_csv', 'same-digest',
            'portfolio-analysis.csv', '2026-12-23T12:00:00Z',
            'provider_ai_analysis')"""
    db.execute(sql, ("a1",))
    with pytest.raises(sqlite3.IntegrityError):
        db.execute(sql, ("a2",))


@pytest.mark.parametrize("trigger", [
    "portfolio_source_artifacts_no_update",
    "portfolio_source_artifacts_no_delete",
    "portfolio_cost_basis_observations_no_update",
    "portfolio_cost_basis_observations_no_delete",
    "portfolio_provider_value_observations_no_update",
    "portfolio_provider_value_observations_no_delete",
])
def test_new_portfolio_evidence_tables_are_append_only(trigger):
    db = database()
    row = db.execute(
        "SELECT name FROM sqlite_master WHERE type='trigger' AND name=?", (trigger,)
    ).fetchone()
    assert row == (trigger,)
