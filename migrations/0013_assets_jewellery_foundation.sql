PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS household_assets (
 asset_id TEXT PRIMARY KEY,
 module TEXT NOT NULL CHECK(module IN ('jewellery','real_estate','financial','other')),
 asset_class TEXT NOT NULL,
 lifecycle_status TEXT NOT NULL DEFAULT 'active' CHECK(lifecycle_status IN ('active','disposed','exchanged','archived')),
 source_type TEXT NOT NULL,
 source_reference TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_household_assets_module_status ON household_assets(module,lifecycle_status);
CREATE TABLE IF NOT EXISTS jewellery_items (
 jewellery_item_id TEXT PRIMARY KEY,
 asset_id TEXT NOT NULL UNIQUE REFERENCES household_assets(asset_id),
 subtype TEXT NOT NULL CHECK(subtype IN ('gold','silver','diamond')),
 physicality TEXT NOT NULL DEFAULT 'physical' CHECK(physicality IN ('physical','digital')),
 display_label_envelope TEXT,
 description_envelope TEXT,
 brand_envelope TEXT,
 gross_weight_g REAL CHECK(gross_weight_g IS NULL OR gross_weight_g>=0),
 net_metal_weight_g REAL CHECK(net_metal_weight_g IS NULL OR net_metal_weight_g>=0),
 metal_type TEXT,
 metal_karat REAL CHECK(metal_karat IS NULL OR metal_karat>0),
 silver_fineness REAL CHECK(silver_fineness IS NULL OR silver_fineness>0),
 stone_carat REAL CHECK(stone_carat IS NULL OR stone_carat>=0),
 diamond_colour TEXT,
 diamond_clarity TEXT,
 diamond_cut TEXT,
 recorded_purity TEXT,
 purchase_amount REAL CHECK(purchase_amount IS NULL OR purchase_amount>=0),
 purchase_currency TEXT,
 purchase_date TEXT,
 historical_fx_rate REAL CHECK(historical_fx_rate IS NULL OR historical_fx_rate>0),
 historical_inr_equivalent REAL CHECK(historical_inr_equivalent IS NULL OR historical_inr_equivalent>=0),
 source_sheet TEXT NOT NULL,
 source_row_number INTEGER NOT NULL CHECK(source_row_number>0),
 source_mapping_version TEXT NOT NULL,
 review_status TEXT NOT NULL DEFAULT 'needs_review' CHECK(review_status IN ('needs_review','accepted','rejected')),
 quality_flags_json TEXT NOT NULL DEFAULT '[]',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_jewellery_items_subtype_review ON jewellery_items(subtype,review_status);
CREATE TABLE IF NOT EXISTS asset_ownership_allocations (
 allocation_id TEXT PRIMARY KEY,
 asset_id TEXT NOT NULL REFERENCES household_assets(asset_id),
 owner_code TEXT NOT NULL CHECK(owner_code IN ('owner_1','owner_2','joint','unknown')),
 share_percent REAL CHECK(share_percent IS NULL OR (share_percent>=0 AND share_percent<=100)),
 effective_from TEXT,
 effective_to TEXT,
 source_reference TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_asset_ownership_asset ON asset_ownership_allocations(asset_id,effective_from);
CREATE TABLE IF NOT EXISTS asset_events (
 event_id TEXT PRIMARY KEY,
 asset_id TEXT NOT NULL REFERENCES household_assets(asset_id),
 event_type TEXT NOT NULL CHECK(event_type IN ('acquired','sold','exchanged_out','exchanged_in','corrected','transferred')),
 effective_date TEXT,
 quantity REAL CHECK(quantity IS NULL OR quantity>=0),
 amount REAL CHECK(amount IS NULL OR amount>=0),
 currency TEXT,
 related_asset_id TEXT REFERENCES household_assets(asset_id),
 notes_envelope TEXT,
 source_sheet TEXT,
 source_row_number INTEGER,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_asset_events_asset_date ON asset_events(asset_id,effective_date);
CREATE TABLE IF NOT EXISTS asset_valuation_series (
 series_id TEXT PRIMARY KEY,
 asset_id TEXT NOT NULL REFERENCES household_assets(asset_id),
 value_type TEXT NOT NULL CHECK(value_type IN ('market','realisable','appraisal')),
 currency TEXT NOT NULL,
 unit_basis TEXT NOT NULL,
 method_code TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(asset_id,value_type,currency,unit_basis,method_code)
);
CREATE TABLE IF NOT EXISTS asset_valuation_observations (
 observation_id TEXT PRIMARY KEY,
 series_id TEXT NOT NULL REFERENCES asset_valuation_series(series_id),
 value_amount REAL CHECK(value_amount IS NULL OR value_amount>=0),
 as_of_date TEXT,
 observed_at TEXT NOT NULL,
 source_code TEXT NOT NULL,
 source_reference TEXT,
 confidence TEXT NOT NULL CHECK(confidence IN ('high','medium','low','unverified','unknown')),
 quality_status TEXT NOT NULL CHECK(quality_status IN ('accepted','needs_review','stale','rejected','unknown')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_asset_valuation_observations_series_date ON asset_valuation_observations(series_id,as_of_date DESC,observed_at DESC);
CREATE TABLE IF NOT EXISTS asset_import_batches (
 batch_id TEXT PRIMARY KEY,
 source_name TEXT NOT NULL,
 source_fingerprint TEXT NOT NULL,
 mapping_version TEXT NOT NULL,
 environment TEXT NOT NULL CHECK(environment IN ('preview','production')),
 batch_status TEXT NOT NULL CHECK(batch_status IN ('previewed','committed','rejected','failed')),
 source_row_count INTEGER NOT NULL DEFAULT 0 CHECK(source_row_count>=0),
 accepted_count INTEGER NOT NULL DEFAULT 0 CHECK(accepted_count>=0),
 rejected_count INTEGER NOT NULL DEFAULT 0 CHECK(rejected_count>=0),
 review_count INTEGER NOT NULL DEFAULT 0 CHECK(review_count>=0),
 imported_by TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 committed_at TEXT,
 UNIQUE(source_fingerprint,mapping_version,environment)
);
CREATE TABLE IF NOT EXISTS asset_import_rows (
 import_row_id TEXT PRIMARY KEY,
 batch_id TEXT NOT NULL REFERENCES asset_import_batches(batch_id),
 source_sheet TEXT NOT NULL,
 source_row_number INTEGER NOT NULL CHECK(source_row_number>0),
 row_fingerprint TEXT NOT NULL,
 source_payload_envelope TEXT,
 proposed_asset_id TEXT REFERENCES household_assets(asset_id),
 row_status TEXT NOT NULL CHECK(row_status IN ('accepted','rejected','needs_review','duplicate','historical')),
 exception_codes_json TEXT NOT NULL DEFAULT '[]',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(batch_id,source_sheet,source_row_number)
);
CREATE INDEX IF NOT EXISTS idx_asset_import_rows_batch ON asset_import_rows(batch_id,row_status);
CREATE TABLE IF NOT EXISTS asset_evidence_documents (
 document_id TEXT PRIMARY KEY,
 asset_id TEXT REFERENCES household_assets(asset_id),
 storage_object_key TEXT NOT NULL UNIQUE,
 filename_envelope TEXT,
 metadata_envelope TEXT,
 document_type TEXT NOT NULL,
 content_encryption_version TEXT NOT NULL,
 uploaded_at TEXT NOT NULL,
 uploaded_by TEXT NOT NULL,
 review_status TEXT NOT NULL DEFAULT 'needs_review' CHECK(review_status IN ('needs_review','accepted','rejected'))
);
CREATE TABLE IF NOT EXISTS asset_audit_events (
 audit_event_id TEXT PRIMARY KEY,
 actor_code TEXT NOT NULL,
 action_code TEXT NOT NULL,
 entity_type TEXT NOT NULL,
 entity_id TEXT NOT NULL,
 result_code TEXT NOT NULL,
 occurred_at TEXT NOT NULL,
 metadata_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_asset_audit_entity_time ON asset_audit_events(entity_type,entity_id,occurred_at DESC);
CREATE TRIGGER IF NOT EXISTS asset_import_batches_no_update BEFORE UPDATE ON asset_import_batches BEGIN SELECT RAISE(ABORT,'asset import batches are append-only'); END;
CREATE TRIGGER IF NOT EXISTS asset_import_batches_no_delete BEFORE DELETE ON asset_import_batches BEGIN SELECT RAISE(ABORT,'asset import batches are append-only'); END;
CREATE TRIGGER IF NOT EXISTS asset_import_rows_no_update BEFORE UPDATE ON asset_import_rows BEGIN SELECT RAISE(ABORT,'asset import rows are append-only'); END;
CREATE TRIGGER IF NOT EXISTS asset_import_rows_no_delete BEFORE DELETE ON asset_import_rows BEGIN SELECT RAISE(ABORT,'asset import rows are append-only'); END;
CREATE TRIGGER IF NOT EXISTS asset_valuation_observations_no_update BEFORE UPDATE ON asset_valuation_observations BEGIN SELECT RAISE(ABORT,'asset valuation observations are append-only'); END;
CREATE TRIGGER IF NOT EXISTS asset_valuation_observations_no_delete BEFORE DELETE ON asset_valuation_observations BEGIN SELECT RAISE(ABORT,'asset valuation observations are append-only'); END;
CREATE TRIGGER IF NOT EXISTS asset_audit_events_no_update BEFORE UPDATE ON asset_audit_events BEGIN SELECT RAISE(ABORT,'asset audit events are append-only'); END;
CREATE TRIGGER IF NOT EXISTS asset_audit_events_no_delete BEFORE DELETE ON asset_audit_events BEGIN SELECT RAISE(ABORT,'asset audit events are append-only'); END;
INSERT INTO d1_migrations(name) VALUES ('0013_assets_jewellery_foundation.sql');
