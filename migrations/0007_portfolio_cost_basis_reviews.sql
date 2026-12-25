PRAGMA foreign_keys = ON;

-- Review decisions are separate from immutable source observations. A review never
-- upgrades the confidence or provenance of the underlying cost-basis observation.
CREATE TABLE IF NOT EXISTS portfolio_cost_basis_reviews (
  review_id TEXT PRIMARY KEY,
  observation_id TEXT NOT NULL REFERENCES portfolio_cost_basis_observations(observation_id),
  snapshot_id TEXT NOT NULL REFERENCES portfolio_snapshots(snapshot_id),
  position_id TEXT NOT NULL REFERENCES portfolio_positions(position_id),
  review_status TEXT NOT NULL CHECK (review_status IN ('accepted_as_reported', 'rejected', 'needs_evidence')),
  reviewer TEXT NOT NULL,
  reviewed_at TEXT NOT NULL,
  evidence_type TEXT NOT NULL CHECK (evidence_type IN ('broker_statement_reference', 'transaction_ledger_reference', 'owner_attestation')),
  evidence_reference TEXT NOT NULL CHECK (length(trim(evidence_reference)) BETWEEN 1 AND 500),
  observed_isin TEXT NOT NULL CHECK (length(observed_isin) = 12),
  observed_quantity REAL NOT NULL CHECK (observed_quantity >= 0),
  note TEXT CHECK (note IS NULL OR length(note) <= 1000)
);

CREATE INDEX IF NOT EXISTS idx_portfolio_cost_basis_reviews_observation
  ON portfolio_cost_basis_reviews(observation_id, reviewed_at DESC, review_id DESC);

CREATE TRIGGER IF NOT EXISTS portfolio_cost_basis_reviews_no_update
BEFORE UPDATE ON portfolio_cost_basis_reviews BEGIN
  SELECT RAISE(ABORT, 'cost basis reviews are append-only');
END;
CREATE TRIGGER IF NOT EXISTS portfolio_cost_basis_reviews_no_delete
BEFORE DELETE ON portfolio_cost_basis_reviews BEGIN
  SELECT RAISE(ABORT, 'cost basis reviews are append-only');
END;
