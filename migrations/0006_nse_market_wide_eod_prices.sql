PRAGMA foreign_keys = ON;

-- Market-wide NSE cash-equity EOD prices, kept separate from portfolio valuation.
CREATE TABLE IF NOT EXISTS nse_market_eod_prices (
  market_price_id TEXT PRIMARY KEY,
  price_date TEXT NOT NULL,
  isin TEXT NOT NULL,
  symbol TEXT NOT NULL,
  series TEXT NOT NULL CHECK (series = 'EQ'),
  close_price REAL NOT NULL CHECK (close_price > 0),
  previous_close REAL CHECK (previous_close IS NULL OR previous_close > 0),
  traded_volume INTEGER NOT NULL CHECK (traded_volume >= 0),
  source TEXT NOT NULL CHECK (source = 'nse_udiff_final_bhavcopy'),
  source_filename TEXT NOT NULL,
  source_sha256 TEXT NOT NULL,
  imported_at TEXT NOT NULL,
  UNIQUE(isin, price_date, source, source_sha256)
);
CREATE INDEX IF NOT EXISTS idx_nse_market_eod_date_symbol
  ON nse_market_eod_prices(price_date DESC, symbol);
CREATE INDEX IF NOT EXISTS idx_nse_market_eod_isin_date
  ON nse_market_eod_prices(isin, price_date DESC);

CREATE TRIGGER IF NOT EXISTS nse_market_eod_prices_no_update
BEFORE UPDATE ON nse_market_eod_prices BEGIN
  SELECT RAISE(ABORT, 'NSE market EOD prices are append-only');
END;
CREATE TRIGGER IF NOT EXISTS nse_market_eod_prices_no_delete
BEFORE DELETE ON nse_market_eod_prices BEGIN
  SELECT RAISE(ABORT, 'NSE market EOD prices are append-only');
END;
