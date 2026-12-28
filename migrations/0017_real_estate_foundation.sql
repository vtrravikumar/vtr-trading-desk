PRAGMA foreign_keys = ON;

-- Real Estate extends the existing household asset identity. No existing
-- household, jewellery, investment or evidence rows are modified.
CREATE TABLE IF NOT EXISTS real_estate_properties (
  property_asset_id TEXT PRIMARY KEY REFERENCES household_assets(asset_id),
  display_name_envelope TEXT,
  full_address_envelope TEXT,
  property_type TEXT NOT NULL CHECK (
    property_type IN ('apartment','independent_house','land','commercial','other')
  ),
  configuration_code TEXT,
  built_up_area REAL CHECK (built_up_area IS NULL OR built_up_area >= 0),
  carpet_area REAL CHECK (carpet_area IS NULL OR carpet_area >= 0),
  land_area REAL CHECK (land_area IS NULL OR land_area >= 0),
  area_unit TEXT CHECK (area_unit IS NULL OR area_unit IN ('sq_ft','sq_m','sq_yd','acre','hectare')),
  floor_number INTEGER,
  total_floors INTEGER CHECK (total_floors IS NULL OR total_floors > 0),
  acquisition_date TEXT,
  agreement_date TEXT,
  registration_date TEXT,
  possession_date TEXT,
  review_status TEXT NOT NULL DEFAULT 'needs_review'
    CHECK (review_status IN ('needs_review','accepted','rejected')),
  quality_flags_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_real_estate_properties_review
  ON real_estate_properties(review_status, property_type);

CREATE TRIGGER IF NOT EXISTS real_estate_property_requires_matching_asset_module
BEFORE INSERT ON real_estate_properties
WHEN NOT EXISTS (
  SELECT 1 FROM household_assets
   WHERE asset_id = NEW.property_asset_id AND module = 'real_estate'
)
BEGIN SELECT RAISE(ABORT, 'real estate property requires a real_estate household asset'); END;

CREATE TRIGGER IF NOT EXISTS real_estate_property_module_is_immutable
BEFORE UPDATE OF property_asset_id ON real_estate_properties
WHEN NEW.property_asset_id <> OLD.property_asset_id
BEGIN SELECT RAISE(ABORT, 'real estate property identity is immutable'); END;

-- Historical acquisition/setup/improvement facts. Monetary values are integer
-- minor units; sensitive descriptions and references are encrypted envelopes.
CREATE TABLE IF NOT EXISTS real_estate_cost_records (
  cost_record_id TEXT PRIMARY KEY,
  property_asset_id TEXT NOT NULL REFERENCES real_estate_properties(property_asset_id),
  cost_category TEXT NOT NULL,
  cost_class TEXT NOT NULL CHECK (
    cost_class IN (
      'acquisition','statutory_charge','property_setup',
      'capital_improvement','movable_asset_purchase','other'
    )
  ),
  amount_minor INTEGER CHECK (amount_minor IS NULL OR amount_minor >= 0),
  tax_amount_minor INTEGER CHECK (tax_amount_minor IS NULL OR tax_amount_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (length(currency) = 3),
  transaction_date TEXT,
  payment_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (payment_status IN ('paid','partially_paid','unpaid','unknown')),
  description_envelope TEXT,
  invoice_reference_envelope TEXT,
  notes_envelope TEXT,
  source_type TEXT NOT NULL CHECK (source_type IN ('workbook','document','manual','other')),
  source_import_row_id TEXT UNIQUE REFERENCES asset_import_rows(import_row_id),
  review_status TEXT NOT NULL DEFAULT 'needs_review'
    CHECK (review_status IN ('needs_review','accepted','rejected')),
  supersedes_cost_record_id TEXT REFERENCES real_estate_cost_records(cost_record_id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_real_estate_cost_property_date
  ON real_estate_cost_records(property_asset_id, transaction_date, cost_class);
CREATE INDEX IF NOT EXISTS idx_real_estate_cost_review
  ON real_estate_cost_records(review_status, cost_category);

-- Operating expenses and utility bills. Missing amounts/status/readings remain
-- NULL/unknown rather than being inferred from neighbouring periods.
CREATE TABLE IF NOT EXISTS real_estate_expenses (
  expense_id TEXT PRIMARY KEY,
  property_asset_id TEXT NOT NULL REFERENCES real_estate_properties(property_asset_id),
  expense_category TEXT NOT NULL CHECK (
    expense_category IN (
      'maintenance','electricity','water','property_tax','insurance',
      'repairs','security','other'
    )
  ),
  recurrence_type TEXT NOT NULL DEFAULT 'unknown'
    CHECK (recurrence_type IN ('recurring','one_time','unknown')),
  period_start TEXT,
  period_end TEXT,
  invoice_date TEXT,
  due_date TEXT,
  paid_date TEXT,
  amount_minor INTEGER CHECK (amount_minor IS NULL OR amount_minor >= 0),
  tax_amount_minor INTEGER CHECK (tax_amount_minor IS NULL OR tax_amount_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (length(currency) = 3),
  payment_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (payment_status IN ('paid','partially_paid','unpaid','unknown')),
  meter_start_reading REAL CHECK (meter_start_reading IS NULL OR meter_start_reading >= 0),
  meter_end_reading REAL CHECK (meter_end_reading IS NULL OR meter_end_reading >= 0),
  consumption_value REAL CHECK (consumption_value IS NULL OR consumption_value >= 0),
  consumption_unit TEXT CHECK (
    consumption_unit IS NULL OR consumption_unit IN ('kWh','kL','unit','other')
  ),
  invoice_reference_envelope TEXT,
  description_envelope TEXT,
  notes_envelope TEXT,
  source_type TEXT NOT NULL CHECK (source_type IN ('workbook','document','manual','other')),
  source_import_row_id TEXT UNIQUE REFERENCES asset_import_rows(import_row_id),
  review_status TEXT NOT NULL DEFAULT 'needs_review'
    CHECK (review_status IN ('needs_review','accepted','rejected')),
  supersedes_expense_id TEXT REFERENCES real_estate_expenses(expense_id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (period_start IS NULL OR period_end IS NULL OR period_start <= period_end),
  CHECK (
    meter_start_reading IS NULL OR meter_end_reading IS NULL
    OR meter_end_reading >= meter_start_reading
  )
);

CREATE INDEX IF NOT EXISTS idx_real_estate_expenses_property_period
  ON real_estate_expenses(property_asset_id, period_start, expense_category);
CREATE INDEX IF NOT EXISTS idx_real_estate_expenses_review
  ON real_estate_expenses(review_status, payment_status, expense_category);

-- Accepted cost and expense facts are corrected by superseding records, never
-- edited or deleted in place. Property identity remains maintainable/auditable.
CREATE TRIGGER IF NOT EXISTS real_estate_cost_records_no_update
BEFORE UPDATE ON real_estate_cost_records
BEGIN SELECT RAISE(ABORT, 'real estate cost records are append-only'); END;
CREATE TRIGGER IF NOT EXISTS real_estate_cost_records_no_delete
BEFORE DELETE ON real_estate_cost_records
BEGIN SELECT RAISE(ABORT, 'real estate cost records are append-only'); END;
CREATE TRIGGER IF NOT EXISTS real_estate_expenses_no_update
BEFORE UPDATE ON real_estate_expenses
BEGIN SELECT RAISE(ABORT, 'real estate expenses are append-only'); END;
CREATE TRIGGER IF NOT EXISTS real_estate_expenses_no_delete
BEFORE DELETE ON real_estate_expenses
BEGIN SELECT RAISE(ABORT, 'real estate expenses are append-only'); END;

INSERT INTO d1_migrations(name) VALUES ('0017_real_estate_foundation.sql');
