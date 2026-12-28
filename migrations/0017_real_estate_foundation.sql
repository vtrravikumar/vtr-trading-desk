PRAGMA foreign_keys = ON;

-- Real-estate property details and operating expenses. This migration is
-- additive: it does not modify existing household assets or Production data.
CREATE TABLE IF NOT EXISTS real_estate_properties (
  property_asset_id TEXT PRIMARY KEY REFERENCES household_assets(asset_id),
  display_label TEXT NOT NULL,
  address_envelope TEXT,
  details_envelope TEXT,
  acquisition_date TEXT,
  acquisition_cost REAL CHECK (acquisition_cost IS NULL OR acquisition_cost >= 0),
  acquisition_currency TEXT NOT NULL DEFAULT 'INR',
  acquisition_cost_basis TEXT NOT NULL DEFAULT 'owner_recorded'
    CHECK (acquisition_cost_basis IN ('owner_recorded','source_reconciled','unknown')),
  review_status TEXT NOT NULL DEFAULT 'needs_review'
    CHECK (review_status IN ('needs_review','accepted','rejected')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS real_estate_asset_links (
  property_asset_id TEXT NOT NULL REFERENCES real_estate_properties(property_asset_id),
  component_asset_id TEXT NOT NULL REFERENCES household_assets(asset_id),
  component_category TEXT NOT NULL
    CHECK (component_category IN ('electrical_fittings','furniture','appliance','other')),
  relationship_type TEXT NOT NULL DEFAULT 'part_of_property'
    CHECK (relationship_type IN ('part_of_property','located_at_property')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (property_asset_id, component_asset_id),
  CHECK (property_asset_id <> component_asset_id)
);

CREATE INDEX IF NOT EXISTS idx_real_estate_asset_links_component
  ON real_estate_asset_links(component_asset_id);

CREATE TABLE IF NOT EXISTS real_estate_expenses (
  expense_id TEXT PRIMARY KEY,
  property_asset_id TEXT NOT NULL REFERENCES real_estate_properties(property_asset_id),
  expense_category TEXT NOT NULL
    CHECK (expense_category IN ('maintenance','electricity','water','property_tax','insurance','repair','other')),
  period_start TEXT,
  period_end TEXT,
  period_label_envelope TEXT,
  invoice_date TEXT,
  due_date TEXT,
  amount REAL NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  payment_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (payment_status IN ('unknown','unpaid','partially_paid','paid','disputed')),
  payment_date TEXT,
  meter_start REAL CHECK (meter_start IS NULL OR meter_start >= 0),
  meter_end REAL CHECK (meter_end IS NULL OR meter_end >= 0),
  consumption REAL CHECK (consumption IS NULL OR consumption >= 0),
  unit_rate REAL CHECK (unit_rate IS NULL OR unit_rate >= 0),
  invoice_reference_envelope TEXT,
  notes_envelope TEXT,
  source_sheet TEXT,
  source_row_number INTEGER CHECK (source_row_number IS NULL OR source_row_number > 0),
  source_mapping_version TEXT,
  source_reference_envelope TEXT,
  review_status TEXT NOT NULL DEFAULT 'needs_review'
    CHECK (review_status IN ('needs_review','accepted','rejected')),
  supersedes_expense_id TEXT REFERENCES real_estate_expenses(expense_id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (period_start IS NULL OR period_end IS NULL OR period_start <= period_end),
  CHECK ((source_sheet IS NULL AND source_row_number IS NULL AND source_mapping_version IS NULL) OR
         (source_sheet IS NOT NULL AND source_row_number IS NOT NULL AND source_mapping_version IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_real_estate_expenses_source_row
  ON real_estate_expenses(property_asset_id, source_sheet, source_row_number, source_mapping_version)
  WHERE source_sheet IS NOT NULL AND source_row_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_real_estate_expenses_property_period
  ON real_estate_expenses(property_asset_id, expense_category, period_start, period_end);

CREATE TABLE IF NOT EXISTS real_estate_expense_events (
  expense_event_id TEXT PRIMARY KEY,
  expense_id TEXT NOT NULL REFERENCES real_estate_expenses(expense_id),
  event_type TEXT NOT NULL
    CHECK (event_type IN ('recorded','marked_paid','payment_status_changed','corrected','superseded','reviewed')),
  effective_date TEXT,
  payment_status TEXT
    CHECK (payment_status IS NULL OR payment_status IN ('unknown','unpaid','partially_paid','paid','disputed')),
  superseding_expense_id TEXT REFERENCES real_estate_expenses(expense_id),
  notes_envelope TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_real_estate_expense_events_expense
  ON real_estate_expense_events(expense_id, created_at);

CREATE TRIGGER IF NOT EXISTS real_estate_expenses_no_update
BEFORE UPDATE ON real_estate_expenses
BEGIN
  SELECT RAISE(ABORT, 'real estate expenses are append-only; create a superseding record');
END;

CREATE TRIGGER IF NOT EXISTS real_estate_expenses_no_delete
BEFORE DELETE ON real_estate_expenses
BEGIN
  SELECT RAISE(ABORT, 'real estate expenses are append-only');
END;

CREATE TRIGGER IF NOT EXISTS real_estate_expense_events_no_update
BEFORE UPDATE ON real_estate_expense_events
BEGIN
  SELECT RAISE(ABORT, 'real estate expense events are append-only');
END;

CREATE TRIGGER IF NOT EXISTS real_estate_expense_events_no_delete
BEFORE DELETE ON real_estate_expense_events
BEGIN
  SELECT RAISE(ABORT, 'real estate expense events are append-only');
END;

INSERT INTO d1_migrations(name) VALUES ('0017_real_estate_foundation.sql');
