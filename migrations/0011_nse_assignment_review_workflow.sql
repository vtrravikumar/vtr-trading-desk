PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS nse_company_industry_assignment_reviews (
  review_id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL REFERENCES nse_company_industry_assignments(assignment_id),
  decision TEXT NOT NULL CHECK (decision IN ('verified','rejected')),
  reviewer TEXT NOT NULL,
  reviewed_at TEXT NOT NULL,
  evidence_reference TEXT,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_nse_assignment_reviews_latest
 ON nse_company_industry_assignment_reviews(assignment_id,reviewed_at DESC,review_id DESC);
CREATE TRIGGER IF NOT EXISTS nse_assignment_reviews_no_update
BEFORE UPDATE ON nse_company_industry_assignment_reviews BEGIN
 SELECT RAISE(ABORT,'NSE assignment reviews are append-only');
END;
CREATE TRIGGER IF NOT EXISTS nse_assignment_reviews_no_delete
BEFORE DELETE ON nse_company_industry_assignment_reviews BEGIN
 SELECT RAISE(ABORT,'NSE assignment reviews are append-only');
END;
INSERT INTO d1_migrations(name) VALUES ('0011_nse_assignment_review_workflow.sql');
