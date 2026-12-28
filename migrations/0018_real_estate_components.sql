PRAGMA foreign_keys = ON;

-- Separately identifiable property fittings, furniture and appliances.
-- Historical acquisition cost is not a current valuation.
CREATE TABLE IF NOT EXISTS real_estate_components (
  component_asset_id TEXT PRIMARY KEY REFERENCES household_assets(asset_id),
  display_label TEXT NOT NULL,
  component_category TEXT NOT NULL
    CHECK (component_category IN ('electrical_fittings','furniture','appliance','other')),
  details_envelope TEXT,
  acquisition_date TEXT,
  acquisition_cost REAL CHECK (acquisition_cost IS NULL OR acquisition_cost >= 0),
  acquisition_currency TEXT NOT NULL DEFAULT 'INR',
  review_status TEXT NOT NULL DEFAULT 'needs_review'
    CHECK (review_status IN ('needs_review','accepted','rejected')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_real_estate_components_category
  ON real_estate_components(component_category,review_status);

INSERT INTO d1_migrations(name) VALUES ('0018_real_estate_components.sql');
