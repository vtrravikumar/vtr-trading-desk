-- Persist Upstox historical daily candles separately from NSE EOD observations.
CREATE TABLE IF NOT EXISTS upstox_daily_candles (
  candle_id TEXT PRIMARY KEY,
  instrument_key TEXT NOT NULL,
  candle_date TEXT NOT NULL,
  open_price REAL NOT NULL CHECK (open_price > 0),
  high_price REAL NOT NULL CHECK (high_price > 0),
  low_price REAL NOT NULL CHECK (low_price > 0),
  close_price REAL NOT NULL CHECK (close_price > 0),
  volume INTEGER NOT NULL CHECK (volume >= 0),
  open_interest INTEGER CHECK (open_interest IS NULL OR open_interest >= 0),
  source TEXT NOT NULL CHECK (source = 'upstox_historical_candle_v3'),
  source_sha256 TEXT NOT NULL,
  retrieved_at TEXT NOT NULL,
  UNIQUE (instrument_key, candle_date, source, source_sha256),
  CHECK (high_price >= open_price AND high_price >= low_price AND high_price >= close_price),
  CHECK (low_price <= open_price AND low_price <= high_price AND low_price <= close_price)
);
CREATE INDEX IF NOT EXISTS idx_upstox_daily_candles_instrument_date
  ON upstox_daily_candles(instrument_key, candle_date DESC);
CREATE INDEX IF NOT EXISTS idx_upstox_daily_candles_date
  ON upstox_daily_candles(candle_date DESC);
CREATE TRIGGER IF NOT EXISTS upstox_daily_candles_no_update
BEFORE UPDATE ON upstox_daily_candles BEGIN
  SELECT RAISE(ABORT, 'Upstox daily candles are append-only');
END;
CREATE TRIGGER IF NOT EXISTS upstox_daily_candles_no_delete
BEFORE DELETE ON upstox_daily_candles BEGIN
  SELECT RAISE(ABORT, 'Upstox daily candles are append-only');
END;
INSERT INTO d1_migrations(name) VALUES ('0022_upstox_daily_candles.sql');
