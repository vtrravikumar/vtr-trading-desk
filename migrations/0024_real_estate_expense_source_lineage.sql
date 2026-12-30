-- Preserve workbook provenance on append-only corrected expenses without weakening
-- idempotency for original imports. A source row has one root record and each
-- expense may have at most one direct replacement.
DROP INDEX IF EXISTS idx_real_estate_expenses_source_row;
CREATE UNIQUE INDEX idx_real_estate_expenses_source_root
  ON real_estate_expenses(property_asset_id, source_sheet, source_row_number, source_mapping_version)
  WHERE source_sheet IS NOT NULL AND source_row_number IS NOT NULL
    AND supersedes_expense_id IS NULL;
CREATE UNIQUE INDEX idx_real_estate_expenses_single_replacement
  ON real_estate_expenses(supersedes_expense_id)
  WHERE supersedes_expense_id IS NOT NULL;

INSERT INTO d1_migrations(name) VALUES ('0024_real_estate_expense_source_lineage.sql');
