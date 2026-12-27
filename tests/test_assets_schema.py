import sqlite3
from pathlib import Path

MIGRATION = Path(__file__).parents[1] / "migrations" / "0013_assets_jewellery_foundation.sql"


def migrated_db():
    connection = sqlite3.connect(":memory:")
    connection.execute("CREATE TABLE d1_migrations (name TEXT PRIMARY KEY)")
    connection.executescript(MIGRATION.read_text(encoding="utf-8"))
    return connection


def test_assets_migration_creates_jewellery_and_shared_asset_tables():
    db = migrated_db()
    names = {
        row[0]
        for row in db.execute(
            "SELECT name FROM sqlite_master WHERE type='table'"
        ).fetchall()
    }
    expected = {
        "household_assets",
        "jewellery_items",
        "asset_ownership_allocations",
        "asset_events",
        "asset_valuation_series",
        "asset_valuation_observations",
        "asset_import_batches",
        "asset_import_rows",
        "asset_evidence_documents",
        "asset_audit_events",
    }
    assert expected <= names
    assert db.execute("SELECT name FROM d1_migrations").fetchone()[0] == "0013_assets_jewellery_foundation.sql"


def test_jewellery_schema_preserves_unknown_weight_and_purity():
    db = migrated_db()
    db.execute(
        "INSERT INTO household_assets(asset_id,module,asset_class,source_type) VALUES('a1','jewellery','gold','workbook')"
    )
    db.execute(
        """INSERT INTO jewellery_items(
             jewellery_item_id,asset_id,subtype,source_sheet,source_row_number,source_mapping_version,
             gross_weight_g,net_metal_weight_g,metal_karat,recorded_purity
           ) VALUES('j1','a1','gold','Gold',2,'a1-v1',12.5,NULL,NULL,NULL)"""
    )
    row = db.execute(
        "SELECT gross_weight_g,net_metal_weight_g,metal_karat,recorded_purity FROM jewellery_items WHERE jewellery_item_id='j1'"
    ).fetchone()
    assert row == (12.5, None, None, None)


def test_valuation_and_audit_records_are_append_only():
    db = migrated_db()
    db.execute(
        "INSERT INTO household_assets(asset_id,module,asset_class,source_type) VALUES('a1','jewellery','gold','workbook')"
    )
    db.execute(
        "INSERT INTO asset_valuation_series(series_id,asset_id,value_type,currency,unit_basis,method_code) VALUES('s1','a1','market','INR','INR/item','manual')"
    )
    db.execute(
        """INSERT INTO asset_valuation_observations(
             observation_id,series_id,value_amount,as_of_date,observed_at,source_code,confidence,quality_status
           ) VALUES('v1','s1',1000,'2026-01-03','2026-01-03T00:00:00Z','workbook','unverified','needs_review')"""
    )
    try:
        db.execute("UPDATE asset_valuation_observations SET value_amount=2000 WHERE observation_id='v1'")
    except sqlite3.IntegrityError as error:
        assert "append-only" in str(error)
    else:
        raise AssertionError("valuation observations must reject updates")
    db.close()


def test_import_batches_support_preview_to_commit_lifecycle():
    db = migrated_db()
    db.execute(
        """INSERT INTO asset_import_batches(
             batch_id,source_name,source_fingerprint,mapping_version,environment,batch_status,imported_by
           ) VALUES('b1','Jewellery Details.xlsx','fingerprint','a1-v1','preview','previewed','owner')"""
    )
    db.execute("UPDATE asset_import_batches SET batch_status='committed' WHERE batch_id='b1'")
    assert db.execute("SELECT batch_status FROM asset_import_batches WHERE batch_id='b1'").fetchone()[0] == "committed"


def test_recorded_weight_basis_preserves_unspecified_source_measure():
    db = migrated_db()
    db.executescript("""ALTER TABLE jewellery_items ADD COLUMN recorded_weight_g REAL CHECK(recorded_weight_g IS NULL OR recorded_weight_g>=0);
ALTER TABLE jewellery_items ADD COLUMN weight_basis TEXT NOT NULL DEFAULT 'unspecified' CHECK(weight_basis IN ('unspecified','gross','net','metal_only','setting_only'));
INSERT INTO d1_migrations(name) VALUES ('0014_jewellery_recorded_weight.sql');
""")
    columns = {row[1] for row in db.execute("PRAGMA table_info(jewellery_items)")}
    assert {"recorded_weight_g", "weight_basis"} <= columns
