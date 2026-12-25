PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS portfolio_asset_class_reviews (
  asset_class_review_id TEXT PRIMARY KEY,
  instrument_id TEXT NOT NULL REFERENCES portfolio_instruments(instrument_id),
  asset_class TEXT NOT NULL CHECK (asset_class IN ('equity','etf','reit','invit','debt','other','unclassified')),
  evidence_type TEXT NOT NULL CHECK (evidence_type IN ('owner_confirmation','broker_statement_description','provider_instrument_master')),
  evidence_reference TEXT,
  reviewer TEXT NOT NULL,
  reviewed_at TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_asset_class_reviews_instrument_time
  ON portfolio_asset_class_reviews(instrument_id, reviewed_at DESC);
CREATE TRIGGER IF NOT EXISTS portfolio_asset_class_reviews_no_update
BEFORE UPDATE ON portfolio_asset_class_reviews BEGIN
  SELECT RAISE(ABORT, 'asset class reviews are append-only');
END;
CREATE TRIGGER IF NOT EXISTS portfolio_asset_class_reviews_no_delete
BEFORE DELETE ON portfolio_asset_class_reviews BEGIN
  SELECT RAISE(ABORT, 'asset class reviews are append-only');
END;

CREATE TABLE IF NOT EXISTS nse_industry_taxonomy_versions (
  taxonomy_version_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'NSE Indices',
  taxonomy_name TEXT NOT NULL,
  source_url TEXT NOT NULL,
  source_version TEXT NOT NULL,
  effective_from TEXT,
  effective_to TEXT,
  source_sha256 TEXT,
  retrieved_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('reference_only','active','superseded','withdrawn')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS nse_industry_taxonomy_nodes (
  taxonomy_node_id TEXT PRIMARY KEY,
  taxonomy_version_id TEXT NOT NULL REFERENCES nse_industry_taxonomy_versions(taxonomy_version_id),
  level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 4),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  parent_code TEXT,
  definition TEXT,
  UNIQUE(taxonomy_version_id, code)
);
CREATE INDEX IF NOT EXISTS idx_nse_taxonomy_nodes_code
  ON nse_industry_taxonomy_nodes(taxonomy_version_id, code);
INSERT INTO d1_migrations (name) VALUES ('0009_classification_quality_and_nse_taxonomy.sql');
