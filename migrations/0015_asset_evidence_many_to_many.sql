PRAGMA foreign_keys = ON;

-- One evidence document may support multiple assets. The legacy asset_id column
-- remains nullable for compatibility; this relation table is authoritative.
CREATE TABLE IF NOT EXISTS asset_evidence_links (
  evidence_link_id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES asset_evidence_documents(document_id),
  asset_id TEXT NOT NULL REFERENCES household_assets(asset_id),
  relationship_type TEXT NOT NULL DEFAULT 'purchase_evidence'
    CHECK (relationship_type IN ('purchase_evidence','purity_certificate','valuation_evidence','other')),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  UNIQUE(document_id, asset_id)
);
CREATE INDEX IF NOT EXISTS idx_asset_evidence_links_asset
  ON asset_evidence_links(asset_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_asset_evidence_links_document
  ON asset_evidence_links(document_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_asset_evidence_documents_uploaded
  ON asset_evidence_documents(uploaded_at DESC);

INSERT INTO d1_migrations(name) VALUES ('0015_asset_evidence_many_to_many.sql');
