-- Daily, source-attributed Chennai reference rates for jewellery valuation.
CREATE TABLE IF NOT EXISTS jewellery_metal_rates (
  rate_id TEXT PRIMARY KEY,
  rate_date TEXT NOT NULL,
  metal_code TEXT NOT NULL CHECK (metal_code IN ('gold_24k','gold_22k','silver_999')),
  rate_per_gram REAL NOT NULL CHECK (rate_per_gram > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  source_code TEXT NOT NULL,
  source_reference TEXT NOT NULL,
  observed_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(rate_date, metal_code, source_code)
);
CREATE INDEX IF NOT EXISTS idx_jewellery_metal_rates_date
  ON jewellery_metal_rates(rate_date DESC, metal_code);
INSERT INTO jewellery_metal_rates
  (rate_id, rate_date, metal_code, rate_per_gram, currency, source_code, source_reference, observed_at)
VALUES
  ('jmr-20261229-gold24-livechennai','2026-12-29','gold_24k',12715,'INR','livechennai','https://www.livechennai.com/gold_silverrate.asp','2026-12-29T09:47:06+05:30'),
  ('jmr-20261229-gold22-livechennai','2026-12-29','gold_22k',11655,'INR','livechennai','https://www.livechennai.com/gold_silverrate.asp','2026-12-29T09:47:06+05:30'),
  ('jmr-20261229-silver-livechennai','2026-12-29','silver_999',165,'INR','livechennai','https://www.livechennai.com/gold_silverrate.asp','2026-12-29T09:47:06+05:30');
INSERT INTO d1_migrations(name) VALUES ('0025_jewellery_daily_metal_rates.sql');
