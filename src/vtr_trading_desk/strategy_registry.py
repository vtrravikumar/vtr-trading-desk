"""SQLite-backed, append-only lifecycle registry for strategy configurations.

Parameter snapshots are immutable. Lifecycle state and audit events are stored
separately so approval/activation never rewrites the strategy definition.
"""
from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .strategy_config import StrategyConfigError, validate_strategy_config


class StrategyRegistryError(ValueError):
    """Raised when a registry operation violates the lifecycle policy."""


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


class StrategyConfigRegistry:
    """A small SQLite registry suitable for local use and later service hosting.

    The database must be backed up and access-controlled by the host application.
    This class does not authenticate actors; callers must supply a verified actor.
    """

    def __init__(self, database: str | Path):
        self.database = str(database)
        with self._connect() as db:
            db.executescript("""
                PRAGMA foreign_keys = ON;
                CREATE TABLE IF NOT EXISTS strategy_configs (
                    config_id TEXT NOT NULL,
                    version INTEGER NOT NULL CHECK(version > 0),
                    strategy_family TEXT NOT NULL CHECK(strategy_family IN ('swing','positional')),
                    status TEXT NOT NULL CHECK(status IN
                      ('draft','pending_approval','approved','active','retired')),
                    config_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    created_by TEXT NOT NULL,
                    approved_at TEXT,
                    approved_by TEXT,
                    activated_at TEXT,
                    activated_by TEXT,
                    PRIMARY KEY(config_id, version)
                );
                CREATE UNIQUE INDEX IF NOT EXISTS one_active_config_per_family
                    ON strategy_configs(strategy_family) WHERE status = 'active';
                CREATE TABLE IF NOT EXISTS strategy_config_events (
                    event_id INTEGER PRIMARY KEY AUTOINCREMENT,
                    config_id TEXT NOT NULL,
                    version INTEGER NOT NULL,
                    event_type TEXT NOT NULL,
                    actor TEXT NOT NULL,
                    occurred_at TEXT NOT NULL,
                    details_json TEXT NOT NULL DEFAULT '{}',
                    FOREIGN KEY(config_id, version)
                      REFERENCES strategy_configs(config_id, version)
                );
            """)

    def _connect(self) -> sqlite3.Connection:
        db = sqlite3.connect(self.database)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        return db

    @staticmethod
    def _actor(actor: str) -> str:
        if not isinstance(actor, str) or not actor.strip():
            raise StrategyRegistryError("a verified, non-empty actor is required")
        return actor.strip()

    @staticmethod
    def _event(db: sqlite3.Connection, config_id: str, version: int,
               event_type: str, actor: str, details: dict[str, Any] | None = None) -> None:
        db.execute(
            """INSERT INTO strategy_config_events
               (config_id, version, event_type, actor, occurred_at, details_json)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (config_id, version, event_type, actor, _now(),
             json.dumps(details or {}, sort_keys=True)),
        )

    def create_draft(self, config: dict[str, Any], actor: str) -> dict[str, Any]:
        actor = self._actor(actor)
        candidate = dict(config)
        candidate["status"] = "draft"
        candidate["created_by"] = actor
        candidate["created_at"] = _now()
        candidate["approved_at"] = None
        candidate["approved_by"] = None
        candidate["activated_at"] = None
        if candidate.get("schema_version") != "1.0":
            raise StrategyRegistryError("schema_version must be 1.0")
        config_id = candidate.get("config_id")
        if not isinstance(config_id, str) or not config_id.strip():
            raise StrategyRegistryError("config_id is required")
        version = candidate.get("version")
        family = candidate.get("strategy_family")
        validate_strategy_config(candidate)
        # Lifecycle metadata is kept in dedicated columns; parameter JSON is immutable.
        payload = {k: v for k, v in candidate.items()
                   if k not in {"status", "created_at", "created_by", "approved_at",
                                "approved_by", "activated_at"}}
        with self._connect() as db:
            db.execute("BEGIN IMMEDIATE")
            try:
                db.execute(
                    """INSERT INTO strategy_configs
                       (config_id, version, strategy_family, status, config_json,
                        created_at, created_by)
                       VALUES (?, ?, ?, 'draft', ?, ?, ?)""",
                    (config_id, version, family, json.dumps(payload, sort_keys=True),
                     candidate["created_at"], actor),
                )
            except sqlite3.IntegrityError as exc:
                raise StrategyRegistryError("configuration version already exists or violates registry constraints") from exc
            self._event(db, config_id, version, "draft_created", actor)
        return self.get(config_id, version)

    def create_next_draft(self, config_id: str, actor: str,
                          parameter_changes: dict[str, Any] | None = None) -> dict[str, Any]:
        """Copy the latest version into a new draft; never mutate an existing snapshot."""
        actor = self._actor(actor)
        latest = self.latest(config_id)
        if latest is None:
            raise StrategyRegistryError("configuration does not exist")
        if latest["status"] == "active":
            # Active version may be used as the basis for a new draft, not edited.
            pass
        payload = dict(latest["config"])
        payload["version"] = latest["version"] + 1
        payload["based_on_version"] = latest["version"]
        payload["change_summary"] = "New version copied from prior configuration"
        changes = parameter_changes or {}
        params = {p["key"]: dict(p) for p in payload["parameters"]}
        for key, value in changes.items():
            if key not in params or not isinstance(value, dict):
                raise StrategyRegistryError(f"change must target an existing parameter object: {key}")
            params[key].update(value)
        payload["parameters"] = list(params.values())
        return self.create_draft(payload, actor)

    def _transition(self, config_id: str, version: int, expected: str,
                    new_status: str, event: str, actor: str,
                    fields: dict[str, Any] | None = None) -> dict[str, Any]:
        actor = self._actor(actor)
        with self._connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute(
                "SELECT * FROM strategy_configs WHERE config_id=? AND version=?",
                (config_id, version),
            ).fetchone()
            if row is None:
                raise StrategyRegistryError("configuration version not found")
            if row["status"] != expected:
                raise StrategyRegistryError(
                    f"cannot {event}: expected {expected}, found {row['status']}"
                )
            assignments = ["status=?"]
            values: list[Any] = [new_status]
            for name, value in (fields or {}).items():
                assignments.append(f"{name}=?")
                values.append(value)
            values.extend([config_id, version])
            db.execute(
                f"UPDATE strategy_configs SET {', '.join(assignments)} "
                "WHERE config_id=? AND version=?",
                values,
            )
            self._event(db, config_id, version, event, actor)
        return self.get(config_id, version)

    def submit_for_approval(self, config_id: str, version: int, actor: str) -> dict[str, Any]:
        return self._transition(config_id, version, "draft", "pending_approval",
                                "submitted_for_approval", actor)

    def approve(self, config_id: str, version: int, actor: str) -> dict[str, Any]:
        actor = self._actor(actor)
        return self._transition(config_id, version, "pending_approval", "approved",
                                "approved", actor,
                                {"approved_at": _now(), "approved_by": actor})

    def activate(self, config_id: str, version: int, actor: str) -> dict[str, Any]:
        actor = self._actor(actor)
        with self._connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute(
                "SELECT * FROM strategy_configs WHERE config_id=? AND version=?",
                (config_id, version),
            ).fetchone()
            if row is None or row["status"] != "approved":
                raise StrategyRegistryError("only an approved configuration can be activated")
            existing = db.execute(
                "SELECT config_id, version FROM strategy_configs "
                "WHERE strategy_family=? AND status='active'",
                (row["strategy_family"],),
            ).fetchone()
            if existing:
                raise StrategyRegistryError(
                    "an active configuration already exists for this family; retire it first"
                )
            db.execute(
                """UPDATE strategy_configs SET status='active', activated_at=?, activated_by=?
                   WHERE config_id=? AND version=?""",
                (_now(), actor, config_id, version),
            )
            self._event(db, config_id, version, "activated", actor)
        return self.get(config_id, version)

    def retire(self, config_id: str, version: int, actor: str) -> dict[str, Any]:
        return self._transition(config_id, version, "active", "retired", "retired", actor)

    def rollback(self, config_id: str, version: int, actor: str) -> dict[str, Any]:
        """Activate a prior approved/retired version after retiring current active version."""
        actor = self._actor(actor)
        with self._connect() as db:
            db.execute("BEGIN IMMEDIATE")
            target = db.execute(
                "SELECT * FROM strategy_configs WHERE config_id=? AND version=?",
                (config_id, version),
            ).fetchone()
            if target is None or target["status"] not in {"approved", "retired"}:
                raise StrategyRegistryError("rollback target must be a prior approved or retired version")
            active = db.execute(
                "SELECT * FROM strategy_configs WHERE strategy_family=? AND status='active'",
                (target["strategy_family"],),
            ).fetchone()
            if active and active["config_id"] == config_id and active["version"] == version:
                raise StrategyRegistryError("rollback target is already active")
            if active:
                db.execute(
                    """UPDATE strategy_configs SET status='retired'
                       WHERE config_id=? AND version=?""",
                    (active["config_id"], active["version"]),
                )
                self._event(db, active["config_id"], active["version"],
                            "retired_for_rollback", actor,
                            {"replaced_by": f"{config_id}:{version}"})
            db.execute(
                """UPDATE strategy_configs SET status='active', activated_at=?, activated_by=?
                   WHERE config_id=? AND version=?""",
                (_now(), actor, config_id, version),
            )
            self._event(db, config_id, version, "rollback_activated", actor)
        return self.get(config_id, version)

    def get(self, config_id: str, version: int) -> dict[str, Any]:
        with self._connect() as db:
            row = db.execute(
                "SELECT * FROM strategy_configs WHERE config_id=? AND version=?",
                (config_id, version),
            ).fetchone()
        if row is None:
            raise StrategyRegistryError("configuration version not found")
        return self._present(row)

    def latest(self, config_id: str) -> dict[str, Any] | None:
        with self._connect() as db:
            row = db.execute(
                "SELECT * FROM strategy_configs WHERE config_id=? ORDER BY version DESC LIMIT 1",
                (config_id,),
            ).fetchone()
        return self._present(row) if row else None

    def list_versions(self, config_id: str) -> list[dict[str, Any]]:
        with self._connect() as db:
            rows = db.execute(
                "SELECT * FROM strategy_configs WHERE config_id=? ORDER BY version",
                (config_id,),
            ).fetchall()
        return [self._present(row) for row in rows]

    def events(self, config_id: str, version: int) -> list[dict[str, Any]]:
        with self._connect() as db:
            rows = db.execute(
                """SELECT event_type, actor, occurred_at, details_json
                   FROM strategy_config_events WHERE config_id=? AND version=?
                   ORDER BY event_id""",
                (config_id, version),
            ).fetchall()
        return [{**dict(row), "details": json.loads(row["details_json"])} for row in rows]

    @staticmethod
    def _present(row: sqlite3.Row) -> dict[str, Any]:
        config = json.loads(row["config_json"])
        config.update({
            "status": row["status"], "created_at": row["created_at"],
            "created_by": row["created_by"], "approved_at": row["approved_at"],
            "approved_by": row["approved_by"], "activated_at": row["activated_at"],
            "activated_by": row["activated_by"],
        })
        return {
            "config_id": row["config_id"], "version": row["version"],
            "strategy_family": row["strategy_family"], "status": row["status"],
            "config": config,
        }
