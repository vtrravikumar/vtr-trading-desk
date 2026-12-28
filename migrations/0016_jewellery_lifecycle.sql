-- Jewellery lifecycle uses the existing household asset status and append-only event ledger.
-- No existing rows are changed by this migration.
CREATE INDEX IF NOT EXISTS idx_household_assets_jewellery_history
  ON household_assets(module,lifecycle_status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_asset_events_type_date
  ON asset_events(event_type,effective_date DESC);
INSERT INTO d1_migrations(name) VALUES ('0016_jewellery_lifecycle.sql');
