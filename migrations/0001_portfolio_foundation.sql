PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS portfolio_snapshots (
  snapshot_id TEXT PRIMARY KEY,
  valuation_date TEXT NOT NULL,
  captured_at TEXT NOT NULL,
  source TEXT NOT NULL,
  source_reference TEXT,
  total_equity_value REAL,
  completeness_status TEXT NOT NULL CHECK (completeness_status IN ('complete', 'incomplete', 'unresolved')),
  exception_count INTEGER NOT NULL DEFAULT 0 CHECK (exception_count >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_portfolio_snapshots_captured_at
  ON portfolio_snapshots(captured_at DESC);

CREATE TABLE IF NOT EXISTS portfolio_positions (
  position_id TEXT PRIMARY KEY,
  snapshot_id TEXT NOT NULL REFERENCES portfolio_snapshots(snapshot_id),
  isin TEXT,
  symbol TEXT,
  quantity REAL NOT NULL CHECK (quantity >= 0),
  average_cost REAL,
  closing_price REAL,
  market_value REAL,
  valuation_status TEXT NOT NULL CHECK (valuation_status IN ('valued', 'missing_price', 'unresolved_instrument')),
  asset_class TEXT,
  sector TEXT,
  sector_classification_version TEXT,
  owner_classification TEXT NOT NULL DEFAULT 'unclassified'
    CHECK (owner_classification IN ('core', 'tactical_satellite', 'unclassified')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_portfolio_positions_snapshot
  ON portfolio_positions(snapshot_id);

CREATE TABLE IF NOT EXISTS portfolio_exceptions (
  exception_id TEXT PRIMARY KEY,
  snapshot_id TEXT NOT NULL REFERENCES portfolio_snapshots(snapshot_id),
  position_id TEXT REFERENCES portfolio_positions(position_id),
  code TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_portfolio_exceptions_snapshot
  ON portfolio_exceptions(snapshot_id);
