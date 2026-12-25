PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS portfolio_instruments (
  instrument_id TEXT PRIMARY KEY,
  isin TEXT NOT NULL UNIQUE,
  exchange TEXT NOT NULL DEFAULT 'NSE',
  symbol TEXT,
  instrument_name TEXT,
  asset_class TEXT NOT NULL DEFAULT 'equity',
  instrument_status TEXT NOT NULL DEFAULT 'active'
    CHECK (instrument_status IN ('active','inactive','delisted','unknown')),
  classification_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (classification_status IN ('pending','classified','unavailable','unsupported','unknown')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_portfolio_instruments_symbol
  ON portfolio_instruments(exchange, symbol);

CREATE TABLE IF NOT EXISTS portfolio_classification_observations (
  classification_observation_id TEXT PRIMARY KEY,
  instrument_id TEXT NOT NULL REFERENCES portfolio_instruments(instrument_id),
  provider TEXT NOT NULL,
  provider_endpoint TEXT NOT NULL,
  provider_sector TEXT,
  company_profile TEXT,
  response_sha256 TEXT NOT NULL,
  provider_schema_version TEXT NOT NULL,
  retrieved_at TEXT NOT NULL,
  http_status INTEGER NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('success','not_found','unauthorized','rate_limited','provider_error','invalid_response')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_classification_instrument_time
  ON portfolio_classification_observations(instrument_id, retrieved_at DESC);
CREATE TRIGGER IF NOT EXISTS portfolio_classification_observations_no_update
BEFORE UPDATE ON portfolio_classification_observations BEGIN
  SELECT RAISE(ABORT, 'classification observations are append-only');
END;
CREATE TRIGGER IF NOT EXISTS portfolio_classification_observations_no_delete
BEFORE DELETE ON portfolio_classification_observations BEGIN
  SELECT RAISE(ABORT, 'classification observations are append-only');
END;

CREATE TABLE IF NOT EXISTS portfolio_transactions (
  transaction_id TEXT PRIMARY KEY,
  instrument_id TEXT NOT NULL REFERENCES portfolio_instruments(instrument_id),
  trade_timestamp TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('buy','sell')),
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_price REAL NOT NULL CHECK (unit_price > 0),
  charges REAL NOT NULL DEFAULT 0 CHECK (charges >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  broker TEXT,
  broker_reference TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  reversal_of_transaction_id TEXT REFERENCES portfolio_transactions(transaction_id),
  note TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_portfolio_transactions_instrument_time
  ON portfolio_transactions(instrument_id, trade_timestamp, created_at);
CREATE TRIGGER IF NOT EXISTS portfolio_transactions_no_update
BEFORE UPDATE ON portfolio_transactions BEGIN
  SELECT RAISE(ABORT, 'portfolio transactions are append-only');
END;
CREATE TRIGGER IF NOT EXISTS portfolio_transactions_no_delete
BEFORE DELETE ON portfolio_transactions BEGIN
  SELECT RAISE(ABORT, 'portfolio transactions are append-only');
END;

INSERT INTO d1_migrations (name) VALUES ('0008_instruments_classification_transactions.sql');
