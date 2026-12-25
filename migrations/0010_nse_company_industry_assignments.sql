PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS nse_company_industry_assignments (
  assignment_id TEXT PRIMARY KEY,
  taxonomy_version_id TEXT NOT NULL REFERENCES nse_industry_taxonomy_versions(taxonomy_version_id),
  isin TEXT NOT NULL,
  level1_code TEXT,
  level2_code TEXT,
  level3_code TEXT,
  level4_code TEXT,
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  source_name TEXT NOT NULL,
  source_reference TEXT NOT NULL,
  source_sha256 TEXT NOT NULL,
  imported_at TEXT NOT NULL,
  imported_by TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending_review','verified','rejected','superseded')),
  note TEXT,
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);
CREATE INDEX IF NOT EXISTS idx_nse_company_assignments_isin_date
 ON nse_company_industry_assignments(isin,effective_from DESC);
CREATE INDEX IF NOT EXISTS idx_nse_company_assignments_version_sector
 ON nse_company_industry_assignments(taxonomy_version_id,level2_code);
CREATE TRIGGER IF NOT EXISTS nse_company_assignments_no_update
BEFORE UPDATE ON nse_company_industry_assignments BEGIN
 SELECT RAISE(ABORT,'NSE company assignments are append-only');
END;
CREATE TRIGGER IF NOT EXISTS nse_company_assignments_no_delete
BEFORE DELETE ON nse_company_industry_assignments BEGIN
 SELECT RAISE(ABORT,'NSE company assignments are append-only');
END;
INSERT INTO d1_migrations(name) VALUES ('0010_nse_company_industry_assignments.sql');
