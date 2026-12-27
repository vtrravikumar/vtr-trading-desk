ALTER TABLE jewellery_items ADD COLUMN recorded_weight_g REAL CHECK(recorded_weight_g IS NULL OR recorded_weight_g>=0);
ALTER TABLE jewellery_items ADD COLUMN weight_basis TEXT NOT NULL DEFAULT 'unspecified' CHECK(weight_basis IN ('unspecified','gross','net','metal_only','setting_only'));
INSERT INTO d1_migrations(name) VALUES ('0014_jewellery_recorded_weight.sql');
