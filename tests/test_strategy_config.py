import pytest

from vtr_trading_desk.strategy_config import (
    StrategyConfigError,
    validate_strategy_config,
)


def valid_config():
    return {
        "schema_version": "1.0",
        "config_id": "swing-example",
        "version": 1,
        "strategy_family": "swing",
        "status": "draft",
        "created_at": "2026-12-19T10:00:00+05:30",
        "created_by": "owner",
        "approved_at": None,
        "approved_by": None,
        "activated_at": None,
        "based_on_version": None,
        "risk_policy_ref": "paper-risk-policy-v1",
        "parameters": [
            {
                "key": "fast_ma_period",
                "value_type": "integer",
                "value": 20,
                "minimum": 2,
                "maximum": 200,
                "unit": "trading_days",
                "description": "Illustrative moving-average period."
            }
        ],
    }


def test_valid_draft_configuration_passes():
    validate_strategy_config(valid_config())


def test_approved_configuration_requires_owner_metadata():
    config = valid_config()
    config["status"] = "approved"
    with pytest.raises(StrategyConfigError, match="approval metadata"):
        validate_strategy_config(config)


def test_active_configuration_requires_activation_timestamp():
    config = valid_config()
    config.update(status="active", approved_at="2026-12-19T10:00:00+05:30", approved_by="owner")
    with pytest.raises(StrategyConfigError, match="activated_at"):
        validate_strategy_config(config)


def test_parameter_value_must_respect_bounds():
    config = valid_config()
    config["parameters"][0]["value"] = 250
    with pytest.raises(StrategyConfigError, match="above its maximum"):
        validate_strategy_config(config)


def test_duplicate_parameter_keys_rejected():
    config = valid_config()
    config["parameters"].append(config["parameters"][0].copy())
    with pytest.raises(StrategyConfigError, match="duplicate"):
        validate_strategy_config(config)


def test_strategy_cannot_override_global_risk_limits():
    config = valid_config()
    config["parameters"][0]["key"] = "risk_per_trade"
    with pytest.raises(StrategyConfigError, match="centrally governed"):
        validate_strategy_config(config)


def test_integer_parameter_rejects_boolean():
    config = valid_config()
    config["parameters"][0]["value"] = True
    with pytest.raises(StrategyConfigError, match="integer value"):
        validate_strategy_config(config)
