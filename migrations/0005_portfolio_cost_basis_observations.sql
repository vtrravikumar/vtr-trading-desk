PRAGMA foreign_keys = ON;

-- Generic source-artifact registry. Provider-specific imports (including AI-derived
-- analysis files) are recorded here without widening the broker statement table.
CREATE TABLE IF NOT EXISTS portfolio_source_artifacts (
  artifact_id TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_sha256 TEXT NOT NULL,
  source_filename TEXT NOT NULL,
  captured_at TEXT,
  ingested_at TEXT NOT NULL,
  provenance TEXT NOT NULL CHECK (
    provenance IN ('official_provider', 'provider_ai_analysis', 'owner_entered', 'external')
  ),
  UNIQUE(provider_id, source_type, source_sha256)
);

CREATE INDEX IF NOT EXISTS idx_portfolio_source_artifacts_provider
  ON portfolio_source_artifacts(provider_id, source_type, ingested_at DESC);

-- Append-only cost-basis evidence. average_cost on portfolio_positions remains
-- the convenient current projection; this table preserves the evidence behind it.
CREATE TABLE IF NOT EXISTS portfolio_cost_basis_observations (
  observation_id TEXT PRIMARY KEY,
  artifact_id TEXT NOT NULL REFERENCES portfolio_source_artifacts(artifact_id),
  snapshot_id TEXT NOT NULL REFERENCES portfolio_snapshots(snapshot_id),
  position_id TEXT NOT NULL REFERENCES portfolio_positions(position_id),
  average_cost REAL NOT NULL CHECK (average_cost > 0),
  estimated_invested_value REAL NOT NULL CHECK (estimated_invested_value >= 0),
  provenance TEXT NOT NULL CHECK (
    provenance IN ('official_provider', 'provider_ai_analysis', 'owner_entered', 'external')
  ),
  confidence TEXT NOT NULL CHECK (confidence IN ('high', 'medium', 'low', 'unverified')),
  observed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(artifact_id, position_id)
);

CREATE INDEX IF NOT EXISTS idx_portfolio_cost_basis_position
  ON portfolio_cost_basis_observations(position_id, created_at DESC);

-- Provider-reported market/P&L values are kept separate from statement values
-- and official NSE EOD price observations.
CREATE TABLE IF NOT EXISTS portfolio_provider_value_observations (
  observation_id TEXT PRIMARY KEY,
  artifact_id TEXT NOT NULL REFERENCES portfolio_source_artifacts(artifact_id),
  snapshot_id TEXT NOT NULL REFERENCES portfolio_snapshots(snapshot_id),
  position_id TEXT NOT NULL REFERENCES portfolio_positions(position_id),
  last_traded_price REAL CHECK (last_traded_price IS NULL OR last_traded_price >= 0),
  reported_current_value REAL CHECK (reported_current_value IS NULL OR reported_current_value >= 0),
  reported_pnl REAL,
  reported_pnl_percent REAL,
  provenance TEXT NOT NULL CHECK (
    provenance IN ('official_provider', 'provider_ai_analysis', 'owner_entered', 'external')
  ),
  observed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(artifact_id, position_id)
);

CREATE INDEX IF NOT EXISTS idx_portfolio_provider_values_position
  ON portfolio_provider_value_observations(position_id, created_at DESC);

-- Evidence rows and source artifacts are immutable. Corrections use new artifacts.
CREATE TRIGGER IF NOT EXISTS portfolio_source_artifacts_no_update
BEFORE UPDATE ON portfolio_source_artifacts BEGIN
  SELECT RAISE(ABORT, 'portfolio source artifacts are append-only');
END;
CREATE TRIGGER IF NOT EXISTS portfolio_source_artifacts_no_delete
BEFORE DELETE ON portfolio_source_artifacts BEGIN
  SELECT RAISE(ABORT, 'portfolio source artifacts are append-only');
END;
CREATE TRIGGER IF NOT EXISTS portfolio_cost_basis_observations_no_update
BEFORE UPDATE ON portfolio_cost_basis_observations BEGIN
  SELECT RAISE(ABORT, 'cost basis observations are append-only');
END;
CREATE TRIGGER IF NOT EXISTS portfolio_cost_basis_observations_no_delete
BEFORE DELETE ON portfolio_cost_basis_observations BEGIN
  SELECT RAISE(ABORT, 'cost basis observations are append-only');
END;
CREATE TRIGGER IF NOT EXISTS portfolio_provider_value_observations_no_update
BEFORE UPDATE ON portfolio_provider_value_observations BEGIN
  SELECT RAISE(ABORT, 'provider value observations are append-only');
END;
CREATE TRIGGER IF NOT EXISTS portfolio_provider_value_observations_no_delete
BEFORE DELETE ON portfolio_provider_value_observations BEGIN
  SELECT RAISE(ABORT, 'provider value observations are append-only');
END;
