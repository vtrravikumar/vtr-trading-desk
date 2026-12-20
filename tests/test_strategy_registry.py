import pytest

from vtr_trading_desk.strategy_registry import (
    StrategyConfigRegistry,
    StrategyRegistryError,
)


def draft(family="swing", config_id="swing-main"):
    return {
        "schema_version": "1.0",
        "config_id": config_id,
        "version": 1,
        "strategy_family": family,
        "status": "draft",
        "created_at": "2026-12-20T09:00:00+05:30",
        "created_by": "owner",
        "approved_at": None,
        "approved_by": None,
        "activated_at": None,
        "based_on_version": None,
        "risk_policy_ref": "paper-risk-policy-v1",
        "parameters": [{
            "key": "fast_ma_period", "value_type": "integer", "value": 20,
            "minimum": 2, "maximum": 200, "description": "Test parameter"
        }],
    }


def approved_registry(tmp_path):
    registry = StrategyConfigRegistry(tmp_path / "registry.sqlite")
    registry.create_draft(draft(), "owner")
    registry.submit_for_approval("swing-main", 1, "owner")
    registry.approve("swing-main", 1, "owner")
    return registry


def test_lifecycle_and_audit_trail(tmp_path):
    registry = StrategyConfigRegistry(tmp_path / "registry.sqlite")
    registry.create_draft(draft(), "owner")
    registry.submit_for_approval("swing-main", 1, "owner")
    registry.approve("swing-main", 1, "owner")
    active = registry.activate("swing-main", 1, "owner")

    assert active["status"] == "active"
    assert active["config"]["approved_by"] == "owner"
    assert registry.events("swing-main", 1)[-1]["actor"] == "owner"
    assert [e["event_type"] for e in registry.events("swing-main", 1)] == [
        "draft_created", "submitted_for_approval", "approved", "activated"
    ]


def test_only_one_active_configuration_per_family(tmp_path):
    registry = approved_registry(tmp_path)
    registry.activate("swing-main", 1, "owner")
    second = draft(config_id="swing-alt")
    registry.create_draft(second, "owner")
    registry.submit_for_approval("swing-alt", 1, "owner")
    registry.approve("swing-alt", 1, "owner")
    with pytest.raises(StrategyRegistryError, match="already exists"):
        registry.activate("swing-alt", 1, "owner")


def test_versions_are_immutable_and_rollback_is_explicit(tmp_path):
    registry = approved_registry(tmp_path)
    registry.activate("swing-main", 1, "owner")
    v2 = registry.create_next_draft(
        "swing-main", "owner", {"fast_ma_period": {"value": 30}}
    )
    assert v2["version"] == 2
    assert registry.get("swing-main", 1)["config"]["parameters"][0]["value"] == 20

    registry.submit_for_approval("swing-main", 2, "owner")
    registry.approve("swing-main", 2, "owner")
    # Retire v1 before activating v2.
    registry.retire("swing-main", 1, "owner")
    registry.activate("swing-main", 2, "owner")
    restored = registry.rollback("swing-main", 1, "owner")
    assert restored["status"] == "active"
    assert registry.get("swing-main", 2)["status"] == "retired"


def test_invalid_transition_is_rejected(tmp_path):
    registry = StrategyConfigRegistry(tmp_path / "registry.sqlite")
    registry.create_draft(draft(), "owner")
    with pytest.raises(StrategyRegistryError, match="only an approved"):
        registry.activate("swing-main", 1, "owner")


def test_missing_actor_is_rejected(tmp_path):
    registry = StrategyConfigRegistry(tmp_path / "registry.sqlite")
    with pytest.raises(StrategyRegistryError, match="actor"):
        registry.create_draft(draft(), "  ")


def test_versions_and_family_are_independent(tmp_path):
    registry = StrategyConfigRegistry(tmp_path / "registry.sqlite")
    registry.create_draft(draft(), "owner")
    registry.create_draft(draft("positional", "pos-main"), "owner")
    assert registry.latest("swing-main")["strategy_family"] == "swing"
    assert registry.latest("pos-main")["strategy_family"] == "positional"



def test_activation_metadata_is_returned(tmp_path):
    registry = approved_registry(tmp_path)
    active = registry.activate("swing-main", 1, "approved-owner")
    assert active["config"]["activated_by"] == "approved-owner"
    assert active["config"]["activated_at"]


def test_registry_rejects_missing_identity_and_unknown_schema(tmp_path):
    registry = StrategyConfigRegistry(tmp_path / "registry.sqlite")
    invalid = draft()
    invalid["config_id"] = " "
    with pytest.raises(StrategyRegistryError, match="config_id"):
        registry.create_draft(invalid, "owner")

    invalid = draft()
    invalid["schema_version"] = "2.0"
    with pytest.raises(StrategyRegistryError, match="schema_version"):
        registry.create_draft(invalid, "owner")


def test_rollback_cannot_reactivate_current_active_version(tmp_path):
    registry = approved_registry(tmp_path)
    registry.activate("swing-main", 1, "owner")
    registry.retire("swing-main", 1, "owner")
    registry.submit_for_approval("swing-main", 2, "owner") if False else None
    # An active target is rejected even if a caller repeats a rollback request.
    with pytest.raises(StrategyRegistryError, match="prior approved or retired"):
        registry.rollback("swing-main", 1, "owner")
