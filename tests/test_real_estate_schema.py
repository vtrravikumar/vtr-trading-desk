import sqlite3
from pathlib import Path

ROOT = Path(__file__).parents[1]
MIGRATIONS = [
    "0013_assets_jewellery_foundation.sql",
    "0014_jewellery_recorded_weight.sql",
    "0015_asset_evidence_many_to_many.sql",
    "0016_jewellery_lifecycle.sql",
    "0017_real_estate_foundation.sql",
]


def migrated_db():
    connection = sqlite3.connect(":memory:")
    connection.execute("CREATE TABLE d1_migrations (name TEXT PRIMARY KEY)")
    for migration in MIGRATIONS:
        connection.executescript((ROOT / "migrations" / migration).read_text(encoding="utf-8"))
    return connection


def add_property(db, asset_id="property_test_001"):
    db.execute(
        "INSERT INTO household_assets(asset_id,module,asset_class,source_type) "
        "VALUES(?, 'real_estate', 'residential_property', 'manual')",
        (asset_id,),
    )
    db.execute(
        "INSERT INTO real_estate_properties(property_asset_id,property_type) VALUES(?, 'apartment')",
        (asset_id,),
    )
    return asset_id


def test_real_estate_migration_adds_property_cost_and_expense_tables():
    db = migrated_db()
    names = {
        row[0]
        for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")
    }
    assert {
        "real_estate_properties",
        "real_estate_cost_records",
        "real_estate_expenses",
    } <= names
    assert db.execute(
        "SELECT name FROM d1_migrations WHERE name='0017_real_estate_foundation.sql'"
    ).fetchone()


def test_real_estate_property_rejects_non_real_estate_household_asset():
    db = migrated_db()
    db.execute(
        "INSERT INTO household_assets(asset_id,module,asset_class,source_type) "
        "VALUES('jewellery_test_001', 'jewellery', 'gold', 'manual')"
    )
    try:
        db.execute(
            "INSERT INTO real_estate_properties(property_asset_id,property_type) "
            "VALUES('jewellery_test_001', 'apartment')"
        )
    except sqlite3.IntegrityError as error:
        assert "real_estate household asset" in str(error)
    else:
        raise AssertionError("property records must reference real_estate assets")


def test_real_estate_property_uses_existing_household_asset_and_ownership_model():
    db = migrated_db()
    asset_id = add_property(db)
    db.execute(
        "INSERT INTO asset_ownership_allocations(allocation_id,asset_id,owner_code,share_percent) "
        "VALUES('allocation_test_001', ?, 'owner_1', 50)",
        (asset_id,),
    )
    assert db.execute(
        "SELECT module FROM household_assets WHERE asset_id=?", (asset_id,)
    ).fetchone() == ("real_estate",)
    assert db.execute(
        "SELECT share_percent FROM asset_ownership_allocations WHERE asset_id=?", (asset_id,)
    ).fetchone() == (50.0,)


def test_cost_records_keep_amounts_in_minor_units_and_sensitive_fields_as_envelopes():
    db = migrated_db()
    asset_id = add_property(db)
    db.execute(
        """INSERT INTO real_estate_cost_records(
             cost_record_id,property_asset_id,cost_category,cost_class,
             amount_minor,tax_amount_minor,currency,description_envelope,
             invoice_reference_envelope,source_type
           ) VALUES('cost_test_001',?,'registration','statutory_charge',
                    1250000,50000,'INR','ciphertext-envelope','ciphertext-envelope','manual')""",
        (asset_id,),
    )
    row = db.execute(
        "SELECT amount_minor,tax_amount_minor,description_envelope,invoice_reference_envelope "
        "FROM real_estate_cost_records WHERE cost_record_id='cost_test_001'"
    ).fetchone()
    assert row == (1250000, 50000, "ciphertext-envelope", "ciphertext-envelope")


def test_utility_expense_allows_missing_amount_and_unknown_payment_status():
    db = migrated_db()
    asset_id = add_property(db)
    db.execute(
        """INSERT INTO real_estate_expenses(
             expense_id,property_asset_id,expense_category,period_start,period_end,
             meter_start_reading,meter_end_reading,consumption_value,consumption_unit,
             source_type
           ) VALUES('expense_test_001',?,'electricity','2026-11-01','2026-12-31',
                    100,150,50,'kWh','workbook')""",
        (asset_id,),
    )
    row = db.execute(
        "SELECT amount_minor,payment_status,consumption_value,consumption_unit "
        "FROM real_estate_expenses WHERE expense_id='expense_test_001'"
    ).fetchone()
    assert row == (None, "unknown", 50.0, "kWh")


def test_real_estate_cost_and_expense_records_are_append_only():
    db = migrated_db()
    asset_id = add_property(db)
    db.execute(
        """INSERT INTO real_estate_cost_records(
             cost_record_id,property_asset_id,cost_category,cost_class,amount_minor,source_type
           ) VALUES('cost_test_002',?,'booking','acquisition',100000,'manual')""",
        (asset_id,),
    )
    db.execute(
        """INSERT INTO real_estate_expenses(
             expense_id,property_asset_id,expense_category,amount_minor,source_type
           ) VALUES('expense_test_002',?,'maintenance',10000,'manual')""",
        (asset_id,),
    )
    for statement in (
        "UPDATE real_estate_cost_records SET amount_minor=200000 WHERE cost_record_id='cost_test_002'",
        "DELETE FROM real_estate_cost_records WHERE cost_record_id='cost_test_002'",
        "UPDATE real_estate_expenses SET amount_minor=20000 WHERE expense_id='expense_test_002'",
        "DELETE FROM real_estate_expenses WHERE expense_id='expense_test_002'",
    ):
        try:
            db.execute(statement)
        except sqlite3.IntegrityError as error:
            assert "append-only" in str(error)
        else:
            raise AssertionError("real estate financial facts must be append-only")


def test_real_estate_schema_rejects_invalid_periods_and_decreasing_meter_readings():
    db = migrated_db()
    asset_id = add_property(db)
    invalid_rows = [
        (
            "expense_bad_period",
            asset_id,
            "electricity",
            "2026-12-31",
            "2026-11-01",
            None,
            None,
        ),
        (
            "expense_bad_meter",
            asset_id,
            "electricity",
            None,
            None,
            200,
            100,
        ),
    ]
    for expense_id, property_id, category, start, end, meter_start, meter_end in invalid_rows:
        try:
            db.execute(
                """INSERT INTO real_estate_expenses(
                     expense_id,property_asset_id,expense_category,period_start,period_end,
                     meter_start_reading,meter_end_reading,source_type
                   ) VALUES(?,?,?,?,?,?,?,'manual')""",
                (expense_id, property_id, category, start, end, meter_start, meter_end),
            )
        except sqlite3.IntegrityError:
            pass
        else:
            raise AssertionError("invalid period or meter sequence must be rejected")


def test_real_estate_migration_does_not_drop_or_rewrite_existing_asset_tables():
    sql = (ROOT / "migrations" / "0017_real_estate_foundation.sql").read_text(encoding="utf-8")
    assert "DROP TABLE" not in sql.upper()
    assert "DELETE FROM" not in sql.upper()
    assert "UPDATE household_assets" not in sql
    assert "DELETE FROM asset_evidence_documents" not in sql
