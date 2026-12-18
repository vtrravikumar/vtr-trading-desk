import json
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parents[1]
SCHEMA_DIR = ROOT / "schemas" / "v1"
FIXTURE_DIR = ROOT / "tests" / "fixtures" / "contracts" / "v1"


def test_all_v1_schemas_are_valid_json_schemas():
    for schema_path in sorted(SCHEMA_DIR.glob("*.schema.json")):
        schema = json.loads(schema_path.read_text(encoding="utf-8"))
        Draft202012Validator.check_schema(schema)


def test_synthetic_fixtures_validate_against_matching_schemas():
    for fixture_path in sorted(FIXTURE_DIR.glob("*.json")):
        schema_path = SCHEMA_DIR / f"{fixture_path.stem}.schema.json"
        schema = json.loads(schema_path.read_text(encoding="utf-8"))
        payload = json.loads(fixture_path.read_text(encoding="utf-8"))
        validator = Draft202012Validator(schema, format_checker=FormatChecker())
        errors = sorted(validator.iter_errors(payload), key=lambda error: list(error.path))
        assert not errors, f"{fixture_path.name}: " + "; ".join(
            f"{list(error.path)}: {error.message}" for error in errors
        )


def test_market_data_fixture_cannot_claim_real_permission():
    payload = json.loads((FIXTURE_DIR / "daily-market-record.json").read_text(encoding="utf-8"))
    assert payload["source"]["usage_permission_id"] == "fixture-only-not-production"


def test_portfolio_fixture_is_unreconciled_and_read_only():
    payload = json.loads((FIXTURE_DIR / "portfolio-snapshot.json").read_text(encoding="utf-8"))
    assert payload["desk"] == "investment"
    assert payload["reconciliation_status"] == "unreconciled"
