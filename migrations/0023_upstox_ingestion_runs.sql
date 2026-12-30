-- Operational history for scheduled Upstox daily-candle ingestion.
CREATE TABLE IF NOT EXISTS upstox_ingestion_runs (
  run_id TEXT PRIMARY KEY,
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('scheduled','manual_replay')),
  scheduled_at TEXT NOT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  run_status TEXT NOT NULL CHECK (run_status IN ('running','succeeded','partial','failed')),
  instruments_total INTEGER NOT NULL DEFAULT 0 CHECK (instruments_total >= 0),
  instruments_succeeded INTEGER NOT NULL DEFAULT 0 CHECK (instruments_succeeded >= 0),
  instruments_empty INTEGER NOT NULL DEFAULT 0 CHECK (instruments_empty >= 0),
  instruments_failed INTEGER NOT NULL DEFAULT 0 CHECK (instruments_failed >= 0),
  candles_returned INTEGER NOT NULL DEFAULT 0 CHECK (candles_returned >= 0),
  candles_inserted INTEGER NOT NULL DEFAULT 0 CHECK (candles_inserted >= 0),
  error_summary TEXT
);
CREATE INDEX IF NOT EXISTS idx_upstox_ingestion_runs_started
  ON upstox_ingestion_runs(started_at DESC);
CREATE TRIGGER IF NOT EXISTS upstox_ingestion_runs_no_update
BEFORE UPDATE ON upstox_ingestion_runs
WHEN OLD.run_status <> 'running'
BEGIN SELECT RAISE(ABORT, 'completed Upstox ingestion runs are immutable'); END;
INSERT INTO d1_migrations(name) VALUES ('0023_upstox_ingestion_runs.sql');
