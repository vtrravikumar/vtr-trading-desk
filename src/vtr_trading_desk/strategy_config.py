"""Validation helpers for versioned, owner-controlled strategy configurations.

This module validates strategy parameters only. Global Risk Wall limits are
maintained separately and cannot be overridden by a strategy configuration.
"""
from __future__ import annotations

from typing import Any


class StrategyConfigError(ValueError):
    """Raised when a strategy configuration is unsafe or internally invalid."""


def validate_strategy_config(config: dict[str, Any]) -> None:
    """Validate semantic invariants not fully expressed by the JSON Schema.

    Raises StrategyConfigError on the first violation. This function does not
    approve or activate a configuration; that remains an owner-controlled step.
    """
    if not isinstance(config, dict):
        raise StrategyConfigError("configuration must be an object")

    family = config.get("strategy_family")
    if family not in {"swing", "positional"}:
        raise StrategyConfigError("strategy_family must be swing or positional")

    version = config.get("version")
    if not isinstance(version, int) or isinstance(version, bool) or version < 1:
        raise StrategyConfigError("version must be a positive integer")

    if not config.get("risk_policy_ref"):
        raise StrategyConfigError("risk_policy_ref is required")

    status = config.get("status")
    if status in {"approved", "active"}:
        if not config.get("approved_at") or not config.get("approved_by"):
            raise StrategyConfigError("approved/active configuration requires owner approval metadata")
    if status == "active" and not config.get("activated_at"):
        raise StrategyConfigError("active configuration requires activated_at")

    parameters = config.get("parameters")
    if not isinstance(parameters, list):
        raise StrategyConfigError("parameters must be a list")

    seen: set[str] = set()
    for parameter in parameters:
        if not isinstance(parameter, dict):
            raise StrategyConfigError("each parameter must be an object")
        key = parameter.get("key")
        if not isinstance(key, str) or not key:
            raise StrategyConfigError("each parameter requires a key")
        if key in seen:
            raise StrategyConfigError(f"duplicate parameter key: {key}")
        seen.add(key)

        value_type = parameter.get("value_type")
        value = parameter.get("value")
        if value_type == "integer":
            if not isinstance(value, int) or isinstance(value, bool):
                raise StrategyConfigError(f"{key} must have an integer value")
        elif value_type == "number":
            if not isinstance(value, (int, float)) or isinstance(value, bool):
                raise StrategyConfigError(f"{key} must have a numeric value")
        elif value_type == "boolean":
            if not isinstance(value, bool):
                raise StrategyConfigError(f"{key} must have a boolean value")
        elif value_type in {"string", "enum"}:
            if not isinstance(value, str):
                raise StrategyConfigError(f"{key} must have a string value")
        else:
            raise StrategyConfigError(f"{key} has unsupported value_type")

        if value_type in {"integer", "number"}:
            minimum = parameter.get("minimum")
            maximum = parameter.get("maximum")
            if minimum is not None and value < minimum:
                raise StrategyConfigError(f"{key} is below its minimum")
            if maximum is not None and value > maximum:
                raise StrategyConfigError(f"{key} is above its maximum")

        allowed_values = parameter.get("allowed_values")
        if allowed_values is not None and value not in allowed_values:
            raise StrategyConfigError(f"{key} is not in allowed_values")

        # Strategy files cannot define or override global risk controls.
        if key in {
            "risk_per_trade",
            "max_open_risk",
            "daily_loss_limit",
            "weekly_loss_limit",
            "max_drawdown",
            "max_position_notional",
            "max_concurrent_positions",
            "capital_allocation",
        }:
            raise StrategyConfigError(f"{key} is a centrally governed risk/capital control, not a strategy parameter")
