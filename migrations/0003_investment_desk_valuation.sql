PRAGMA foreign_keys = ON;

-- Owner-authorised Investment Desk statement imports. This stores broker-reported
-- positions separately from subsequent NSE EOD price observations and valuations.
CREATE TABLE IF NOT EXISTS portfolio_imports (
  import_id TEXT PRIMARY KEY,
  source TEXT NOT NULL CHECK (source = 'hdfc_sky'),
  statement_date TEXT NOT NULL,
  source_sha256 TEXT NOT NULL,
  source_filename TEXT NOT NULL,
  reported_holding_value REAL NOT NULL CHECK (reported_holding_value >= 0),
  parsed_holding_count INTEGER NOT NULL CHECK (parsed_holding_count > 0),
  reconciliation_status TEXT NOT NULL CHECK (reconciliation_status IN ('matched', 'exception')),
  reconciliation_difference REAL NOT NULL,
  imported_by TEXT NOT NULL,
  imported_at TEXT NOT NULL,
  UNIQUE(source, source_sha256)
);

CREATE TABLE IF NOT EXISTS portfolio_price_observations (
  observation_id TEXT PRIMARY KEY,
  isin TEXT NOT NULL,
  symbol TEXT NOT NULL,
  series TEXT NOT NULL,
  price_date TEXT NOT NULL,
  close_price REAL NOT NULL CHECK (close_price > 0),
  previous_close REAL CHECK (previous_close IS NULL OR previous_close > 0),
  source TEXT NOT NULL CHECK (source = 'nse_udiff_final_bhavcopy'),
  source_filename TEXT NOT NULL,
  source_sha256 TEXT NOT NULL,
  observed_at TEXT NOT NULL,
  UNIQUE(isin, price_date, source, source_sha256)
);
CREATE INDEX IF NOT EXISTS idx_portfolio_prices_isin_date
  ON portfolio_price_observations(isin, price_date DESC);

CREATE TABLE IF NOT EXISTS portfolio_valuations (
  valuation_id TEXT PRIMARY KEY,
  import_id TEXT NOT NULL REFERENCES portfolio_imports(import_id),
  valuation_date TEXT NOT NULL,
  calculated_at TEXT NOT NULL,
  total_market_value REAL,
  valued_position_count INTEGER NOT NULL CHECK (valued_position_count >= 0),
  unresolved_position_count INTEGER NOT NULL CHECK (unresolved_position_count >= 0),
  completeness_status TEXT NOT NULL CHECK (completeness_status IN ('complete', 'incomplete', 'unresolved')),
  price_source TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_portfolio_valuations_import_date
  ON portfolio_valuations(import_id, valuation_date DESC);

CREATE TABLE IF NOT EXISTS portfolio_valuation_lines (
  valuation_id TEXT NOT NULL REFERENCES portfolio_valuations(valuation_id),
  position_id TEXT NOT NULL REFERENCES portfolio_positions(position_id),
  isin TEXT,
  quantity REAL NOT NULL CHECK (quantity >= 0),
  close_price REAL CHECK (close_price IS NULL OR close_price > 0),
  price_date TEXT,
  market_value REAL CHECK (market_value IS NULL OR market_value >= 0),
  status TEXT NOT NULL CHECK (status IN ('valued', 'missing_price', 'unresolved_instrument')),
  PRIMARY KEY (valuation_id, position_id)
);

-- Evidence records are append-only; corrections use new imports/observations/valuations.
CREATE TRIGGER IF NOT EXISTS portfolio_imports_no_update
BEFORE UPDATE ON portfolio_imports BEGIN
  SELECT RAISE(ABORT, 'portfolio imports are append-only');
END;
CREATE TRIGGER IF NOT EXISTS portfolio_imports_no_delete
BEFORE DELETE ON portfolio_imports BEGIN
  SELECT RAISE(ABORT, 'portfolio imports are append-only');
END;
CREATE TRIGGER IF NOT EXISTS portfolio_price_observations_no_update
BEFORE UPDATE ON portfolio_price_observations BEGIN
  SELECT RAISE(ABORT, 'portfolio price observations are append-only');
END;
CREATE TRIGGER IF NOT EXISTS portfolio_price_observations_no_delete
BEFORE DELETE ON portfolio_price_observations BEGIN
  SELECT RAISE(ABORT, 'portfolio price observations are append-only');
END;
CREATE TRIGGER IF NOT EXISTS portfolio_valuations_no_update
BEFORE UPDATE ON portfolio_valuations BEGIN
  SELECT RAISE(ABORT, 'portfolio valuations are append-only');
END;
CREATE TRIGGER IF NOT EXISTS portfolio_valuations_no_delete
BEFORE DELETE ON portfolio_valuations BEGIN
  SELECT RAISE(ABORT, 'portfolio valuations are append-only');
END;
CREATE TRIGGER IF NOT EXISTS portfolio_valuation_lines_no_update
BEFORE UPDATE ON portfolio_valuation_lines BEGIN
  SELECT RAISE(ABORT, 'portfolio valuation lines are append-only');
END;
CREATE TRIGGER IF NOT EXISTS portfolio_valuation_lines_no_delete
BEFORE DELETE ON portfolio_valuation_lines BEGIN
  SELECT RAISE(ABORT, 'portfolio valuation lines are append-only');
END;
