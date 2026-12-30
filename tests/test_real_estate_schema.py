import sqlite3
from pathlib import Path

ROOT = Path(__file__).parents[1]
MIGRATIONS = [
    "0013_assets_jewellery_foundation.sql",
    "0014_jewellery_recorded_weight.sql",
    "0015_asset_evidence_many_to_many.sql",
    "0016_jewellery_lifecycle.sql",
    "0017_real_estate_foundation.sql",
    "0018_real_estate_components.sql",
    "0019_real_estate_review_events.sql",
    "0020_real_estate_expense_supersession.sql",
    "0021_real_estate_cost_nature.sql",
    "0024_real_estate_expense_source_lineage.sql",
]


def migrated_db():
    db = sqlite3.connect(":memory:")
    db.execute("PRAGMA foreign_keys = ON")
    db.execute("CREATE TABLE d1_migrations (name TEXT PRIMARY KEY)")
    for filename in MIGRATIONS:
        db.executescript((ROOT / "migrations" / filename).read_text(encoding="utf-8"))
    return db


def test_real_estate_schema_reuses_household_asset_and_separates_component_categories():
    db = migrated_db()
    tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert {"household_assets", "real_estate_properties", "real_estate_asset_links"} <= tables

    db.execute("INSERT INTO household_assets(asset_id,module,asset_class,source_type) VALUES('property-1','real_estate','apartment','manual')")
    db.execute("INSERT INTO real_estate_properties(property_asset_id,display_label) VALUES('property-1','Ozone Greens')")
    db.execute("INSERT INTO household_assets(asset_id,module,asset_class,source_type) VALUES('component-1','other','appliance','manual')")
    db.execute("INSERT INTO real_estate_asset_links(property_asset_id,component_asset_id,component_category) VALUES('property-1','component-1','appliance')")
    assert db.execute("SELECT component_category FROM real_estate_asset_links WHERE component_asset_id='component-1'").fetchone()[0] == "appliance"


def test_real_estate_components_are_separate_assets_linked_to_the_property():
    db = migrated_db()
    db.execute("INSERT INTO household_assets(asset_id,module,asset_class,source_type) VALUES('property-1','real_estate','residential_property','manual')")
    db.execute("INSERT INTO real_estate_properties(property_asset_id,display_label) VALUES('property-1','Ozone Greens')")
    db.execute("INSERT INTO household_assets(asset_id,module,asset_class,source_type) VALUES('component-1','other','appliance','manual')")
    db.execute("""INSERT INTO real_estate_components(
        component_asset_id,display_label,component_category,acquisition_cost
    ) VALUES('component-1','Refrigerator','appliance',42000)""")
    db.execute("""INSERT INTO real_estate_asset_links(
        property_asset_id,component_asset_id,component_category,relationship_type
    ) VALUES('property-1','component-1','appliance','part_of_property')""")
    row = db.execute("""SELECT c.display_label,c.acquisition_cost,l.relationship_type
        FROM real_estate_components c JOIN real_estate_asset_links l
        ON l.component_asset_id=c.component_asset_id WHERE l.property_asset_id='property-1'""").fetchone()
    assert row == ("Refrigerator", 42000.0, "part_of_property")


def test_real_estate_expense_cost_nature_separates_operating_one_time_and_capital_costs():
    db = migrated_db()
    columns = {r[1]: r for r in db.execute("PRAGMA table_info(real_estate_expenses)")}
    assert columns["cost_nature"][4] == "'operating'"
    db.execute("INSERT INTO household_assets(asset_id,module,asset_class,source_type) VALUES('property-1','real_estate','apartment','manual')")
    db.execute("INSERT INTO real_estate_properties(property_asset_id,display_label) VALUES('property-1','Ozone Greens')")
    for expense_id, nature in [("recurring","operating"),("setup","one_time"),("upgrade","capital_improvement")]:
        db.execute("INSERT INTO real_estate_expenses(expense_id,property_asset_id,expense_category,cost_nature,amount) VALUES(?,?,?,?,100)", (expense_id,"property-1","other",nature))
    assert db.execute("SELECT cost_nature FROM real_estate_expenses ORDER BY expense_id").fetchall() == [("operating",),("one_time",),("capital_improvement",)]
    try:
        db.execute("INSERT INTO real_estate_expenses(expense_id,property_asset_id,expense_category,cost_nature,amount) VALUES('bad','property-1','other','recurring',100)")
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError("unsupported cost nature must be rejected")


def test_real_estate_expenses_preserve_historical_source_and_meter_details():
    db = migrated_db()
    db.execute("INSERT INTO household_assets(asset_id,module,asset_class,source_type) VALUES('property-1','real_estate','apartment','workbook')")
    db.execute("INSERT INTO real_estate_properties(property_asset_id,display_label) VALUES('property-1','Ozone Greens')")
    db.execute("""INSERT INTO real_estate_expenses(
        expense_id,property_asset_id,expense_category,period_start,period_end,amount,
        payment_status,meter_start,meter_end,consumption,source_sheet,source_row_number,source_mapping_version,review_status
    ) VALUES('expense-1','property-1','electricity','2026-01-01','2026-01-31',1850,'paid',1200,1340,140,
             'Electricity',4,'real-estate-workbook-v1','needs_review')""")
    row = db.execute("""SELECT amount,meter_start,meter_end,consumption,source_sheet,source_row_number
                        FROM real_estate_expenses WHERE expense_id='expense-1'""").fetchone()
    assert row == (1850.0, 1200.0, 1340.0, 140.0, "Electricity", 4)


def test_real_estate_expense_source_row_is_idempotent_per_mapping_version():
    db = migrated_db()
    db.execute("INSERT INTO household_assets(asset_id,module,asset_class,source_type) VALUES('property-1','real_estate','apartment','workbook')")
    db.execute("INSERT INTO real_estate_properties(property_asset_id,display_label) VALUES('property-1','Ozone Greens')")
    values = ("expense-1", "property-1", "maintenance", 1250, "paid", "Maintainance", 5, "real-estate-workbook-v1")
    db.execute("""INSERT INTO real_estate_expenses(
        expense_id,property_asset_id,expense_category,amount,payment_status,source_sheet,source_row_number,source_mapping_version
    ) VALUES(?,?,?,?,?,?,?,?)""", values)
    try:
        db.execute("""INSERT INTO real_estate_expenses(
            expense_id,property_asset_id,expense_category,amount,payment_status,source_sheet,source_row_number,source_mapping_version
        ) VALUES('expense-2',?,?,?,?,?,?,?)""", values[1:])
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError("duplicate source row must be rejected")


def test_real_estate_expenses_are_append_only_and_corrected_by_superseding_record():
    db = migrated_db()
    db.execute("INSERT INTO household_assets(asset_id,module,asset_class,source_type) VALUES('property-1','real_estate','apartment','manual')")
    db.execute("INSERT INTO real_estate_properties(property_asset_id,display_label) VALUES('property-1','Ozone Greens')")
    db.execute("INSERT INTO real_estate_expenses(expense_id,property_asset_id,expense_category,amount) VALUES('expense-1','property-1','maintenance',1250)")
    try:
        db.execute("UPDATE real_estate_expenses SET amount=1300 WHERE expense_id='expense-1'")
    except sqlite3.IntegrityError as error:
        assert "append-only" in str(error)
    else:
        raise AssertionError("expense facts must be append-only")
    db.execute("""INSERT INTO real_estate_expenses(
        expense_id,property_asset_id,expense_category,amount,supersedes_expense_id
    ) VALUES('expense-2','property-1','maintenance',1300,'expense-1')""")
    assert db.execute("SELECT supersedes_expense_id FROM real_estate_expenses WHERE expense_id='expense-2'").fetchone()[0] == "expense-1"


def test_real_estate_expense_events_are_append_only():
    db = migrated_db()
    db.execute("INSERT INTO household_assets(asset_id,module,asset_class,source_type) VALUES('property-1','real_estate','apartment','manual')")
    db.execute("INSERT INTO real_estate_properties(property_asset_id,display_label) VALUES('property-1','Ozone Greens')")
    db.execute("INSERT INTO real_estate_expenses(expense_id,property_asset_id,expense_category,amount) VALUES('expense-1','property-1','electricity',800)")
    db.execute("INSERT INTO real_estate_expense_events(expense_event_id,expense_id,event_type,payment_status) VALUES('event-1','expense-1','marked_paid','paid')")
    try:
        db.execute("DELETE FROM real_estate_expense_events WHERE expense_event_id='event-1'")
    except sqlite3.IntegrityError as error:
        assert "append-only" in str(error)
    else:
        raise AssertionError("expense event history must be append-only")


def test_real_estate_migration_is_additive_and_registered():
    db = migrated_db()
    names = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'" )}
    assert "jewellery_items" in names
    assert db.execute("SELECT name FROM d1_migrations WHERE name='0017_real_estate_foundation.sql'").fetchone()
    assert db.execute("SELECT name FROM d1_migrations WHERE name='0020_real_estate_expense_supersession.sql'").fetchone()
    assert db.execute("SELECT name FROM d1_migrations WHERE name='0021_real_estate_cost_nature.sql'").fetchone()
    assert not db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='real_estate_workbook_imports'").fetchone()


def test_real_estate_expense_review_decisions_are_append_only_events():
    db = migrated_db()
    db.execute("INSERT INTO household_assets(asset_id,module,asset_class,source_type) VALUES('property-1','real_estate','apartment','manual')")
    db.execute("INSERT INTO real_estate_properties(property_asset_id,display_label) VALUES('property-1','Ozone Greens')")
    db.execute("INSERT INTO real_estate_expenses(expense_id,property_asset_id,expense_category,amount) VALUES('expense-1','property-1','maintenance',1250)")
    db.execute("""INSERT INTO real_estate_expense_events(
        expense_event_id,expense_id,event_type,review_status
    ) VALUES('review-1','expense-1','reviewed','accepted')""")
    assert db.execute("SELECT review_status FROM real_estate_expense_events WHERE expense_event_id='review-1'").fetchone()[0] == "accepted"
    try:
        db.execute("UPDATE real_estate_expense_events SET review_status='rejected' WHERE expense_event_id='review-1'")
    except sqlite3.IntegrityError as error:
        assert "append-only" in str(error)
    else:
        raise AssertionError("review decisions must remain append-only")


def test_real_estate_expense_can_be_superseded_only_once():
    db = migrated_db()
    db.execute("INSERT INTO household_assets(asset_id,module,asset_class,source_type) VALUES('property-1','real_estate','apartment','manual')")
    db.execute("INSERT INTO real_estate_properties(property_asset_id,display_label) VALUES('property-1','Ozone Greens')")
    db.execute("INSERT INTO real_estate_expenses(expense_id,property_asset_id,expense_category,amount) VALUES('expense-1','property-1','maintenance',1250)")
    db.execute("INSERT INTO real_estate_expenses(expense_id,property_asset_id,expense_category,amount,supersedes_expense_id) VALUES('expense-2','property-1','maintenance',1300,'expense-1')")
    db.execute("INSERT INTO real_estate_expense_events(expense_event_id,expense_id,event_type,superseding_expense_id) VALUES('event-1','expense-1','superseded','expense-2')")
    try:
        db.execute("INSERT INTO real_estate_expense_events(expense_event_id,expense_id,event_type,superseding_expense_id) VALUES('event-2','expense-1','superseded','expense-3')")
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError("an expense may only be superseded once")



def test_real_estate_expense_correction_retains_source_lineage_without_duplicate_root_imports():
    db = migrated_db()
    db.execute("INSERT INTO household_assets(asset_id,module,asset_class,source_type) VALUES('property-1','real_estate','apartment','workbook')")
    db.execute("INSERT INTO real_estate_properties(property_asset_id,display_label) VALUES('property-1','Ozone Greens')")
    db.execute("""INSERT INTO real_estate_expenses(
        expense_id,property_asset_id,expense_category,amount,source_sheet,source_row_number,source_mapping_version
    ) VALUES('expense-1','property-1','electricity',1200,'Electricity',4,'ozone-workbook-v1')""")
    db.execute("""INSERT INTO real_estate_expenses(
        expense_id,property_asset_id,expense_category,amount,source_sheet,source_row_number,source_mapping_version,supersedes_expense_id
    ) VALUES('expense-2','property-1','electricity',1200,'Electricity',4,'ozone-workbook-v1','expense-1')""")
    assert db.execute("""SELECT source_sheet,source_row_number,source_mapping_version,supersedes_expense_id
        FROM real_estate_expenses WHERE expense_id='expense-2'""").fetchone() == ("Electricity", 4, "ozone-workbook-v1", "expense-1")
    try:
        db.execute("""INSERT INTO real_estate_expenses(
            expense_id,property_asset_id,expense_category,amount,source_sheet,source_row_number,source_mapping_version
        ) VALUES('duplicate-root','property-1','electricity',1200,'Electricity',4,'ozone-workbook-v1')""")
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError("duplicate root source imports must remain blocked")
    try:
        db.execute("""INSERT INTO real_estate_expenses(
            expense_id,property_asset_id,expense_category,amount,source_sheet,source_row_number,source_mapping_version,supersedes_expense_id
        ) VALUES('second-replacement','property-1','electricity',1200,'Electricity',4,'ozone-workbook-v1','expense-1')""")
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError("an expense may only have one replacement")
