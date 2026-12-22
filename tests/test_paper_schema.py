"""SQLite contract tests for the D1 paper-trading schema migration."""
from pathlib import Path
import sqlite3

import pytest


MIGRATION = Path(__file__).parents[1] / "migrations" / "0002_paper_trading_foundation.sql"


@pytest.fixture
def db():
    connection = sqlite3.connect(":memory:")
    connection.execute("PRAGMA foreign_keys = ON")
    connection.executescript(MIGRATION.read_text())
    yield connection
    connection.close()


def seed_account(db, family="swing", capital=125_000.0):
    db.execute(
        """INSERT INTO paper_accounts
           (family, initial_capital, cash_balance, created_at, updated_at)
           VALUES (?, ?, ?, '2026-12-22T09:00:00+05:30', '2026-12-22T09:00:00+05:30')""",
        (family, capital, capital),
    )


def test_migration_creates_isolated_accounts_and_all_durable_entities(db):
    expected = {
        "paper_accounts", "paper_cash_ledger", "paper_orders", "paper_fills",
        "paper_positions", "paper_risk_state", "paper_events", "paper_control",
    }
    actual = {row[0] for row in db.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'paper_%'"
    )}
    assert actual == expected
    seed_account(db, "swing")
    seed_account(db, "positional")
    assert db.execute("SELECT SUM(cash_balance) FROM paper_accounts").fetchone()[0] == 250_000


def test_cash_ledger_is_idempotent_and_append_only(db):
    seed_account(db)
    values = ("ledger-1", "idem-1", "swing", "buy_debit", -1000, 124000,
              "order", "order-1", "paper buy", "2026-12-22T10:00:00+05:30",
              "2026-12-22T10:00:00+05:30")
    db.execute(
        """INSERT INTO paper_cash_ledger
           (ledger_id,idempotency_key,family,event_type,amount,cash_after,
            reference_type,reference_id,reason,occurred_at,created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)""", values,
    )
    with pytest.raises(sqlite3.IntegrityError):
        db.execute(
            """INSERT INTO paper_cash_ledger
               (ledger_id,idempotency_key,family,event_type,amount,cash_after,
                reference_type,reference_id,reason,occurred_at,created_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
            ("ledger-2", "idem-1", "swing", "buy_debit", -1000, 123000,
             "order", "order-2", "duplicate", "2026-12-22T10:01:00+05:30",
             "2026-12-22T10:01:00+05:30"),
        )
    with pytest.raises(sqlite3.IntegrityError, match="append-only"):
        db.execute("DELETE FROM paper_cash_ledger WHERE ledger_id='ledger-1'")


def test_orders_fills_and_positions_enforce_valid_references_and_values(db):
    seed_account(db)
    db.execute(
        """INSERT INTO paper_orders
           (order_id,idempotency_key,family,instrument_id,side,order_type,quantity,
            status,submitted_at,updated_at)
           VALUES ('o1','order-key','swing','NSE:AAA','buy','market',10,
                   'accepted','2026-12-22T10:00:00+05:30','2026-12-22T10:00:00+05:30')"""
    )
    db.execute(
        """INSERT INTO paper_fills
           (fill_id,idempotency_key,order_id,quantity,fill_price,fees,execution_cost,
            liquidity_source,filled_at,created_at)
           VALUES ('f1','fill-key','o1',10,100,10,2,'synthetic-paper',
                   '2026-12-22T10:01:00+05:30','2026-12-22T10:01:00+05:30')"""
    )
    with pytest.raises(sqlite3.IntegrityError):
        db.execute(
            """INSERT INTO paper_fills
               (fill_id,idempotency_key,order_id,quantity,fill_price,liquidity_source,
                filled_at,created_at)
               VALUES ('f2','fill-2','missing-order',1,100,'synthetic',
                       '2026-12-22','2026-12-22')"""
        )
    with pytest.raises(sqlite3.IntegrityError):
        db.execute(
            """INSERT INTO paper_positions
               (family,instrument_id,quantity,average_entry_price,stop_price,opened_at,updated_at)
               VALUES ('swing','NSE:AAA',10,100,105,'2026-12-22','2026-12-22')"""
        )


def test_position_schema_allows_a_trailing_stop_above_breakeven(db):
    seed_account(db)
    db.execute(
        """INSERT INTO paper_positions
           (family,instrument_id,quantity,average_entry_price,stop_price,opened_at,updated_at)
           VALUES ('swing','NSE:AAA',10,100,105,'2026-12-22','2026-12-22')"""
    )
    assert db.execute(
        "SELECT stop_price FROM paper_positions WHERE family='swing' AND instrument_id='NSE:AAA'"
    ).fetchone()[0] == 105


def test_risk_state_requires_valid_json_and_control_is_singleton(db):
    seed_account(db)
    with pytest.raises(sqlite3.IntegrityError):
        db.execute(
            """INSERT INTO paper_risk_state
               (family,policy_version,snapshot_json,session_date,state_version,updated_at)
               VALUES ('swing','v1','not-json','2026-12-22',1,'2026-12-22')"""
        )
    db.execute(
        """INSERT INTO paper_risk_state
           (family,policy_version,snapshot_json,session_date,state_version,updated_at)
           VALUES ('swing','v1','{}','2026-12-22',1,'2026-12-22')"""
    )
    db.execute(
        "INSERT INTO paper_control (control_id,kill_switch_active,pause_new_entries,changed_at) VALUES (1,1,1,'2026-12-22')"
    )
    with pytest.raises(sqlite3.IntegrityError):
        db.execute(
            "INSERT INTO paper_control (control_id,changed_at) VALUES (2,'2026-12-22')"
        )
