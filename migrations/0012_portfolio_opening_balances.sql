PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS portfolio_opening_balances (
  opening_balance_id TEXT PRIMARY KEY,
  snapshot_id TEXT NOT NULL REFERENCES portfolio_snapshots(snapshot_id),
  position_id TEXT NOT NULL REFERENCES portfolio_positions(position_id),
  instrument_id TEXT NOT NULL REFERENCES portfolio_instruments(instrument_id),
  as_of_date TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  average_cost REAL,
  cost_basis_provenance TEXT NOT NULL,
  cost_basis_confidence TEXT NOT NULL,
  source_artifact_id TEXT,
  imported_at TEXT NOT NULL,
  imported_by TEXT NOT NULL,
  UNIQUE(snapshot_id, instrument_id)
);
CREATE INDEX IF NOT EXISTS idx_portfolio_opening_balances_instrument
  ON portfolio_opening_balances(instrument_id, as_of_date);
CREATE TRIGGER IF NOT EXISTS portfolio_opening_balances_no_update
BEFORE UPDATE ON portfolio_opening_balances BEGIN
  SELECT RAISE(ABORT, 'portfolio opening balances are append-only');
END;
CREATE TRIGGER IF NOT EXISTS portfolio_opening_balances_no_delete
BEFORE DELETE ON portfolio_opening_balances BEGIN
  SELECT RAISE(ABORT, 'portfolio opening balances are append-only');
END;
INSERT INTO d1_migrations(name) VALUES ('0012_portfolio_opening_balances.sql');
