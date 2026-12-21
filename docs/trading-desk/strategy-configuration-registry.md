# Strategy Configuration Registry

**Milestone:** M1.2 follow-on implementation slice  
**Status:** SQLite-backed lifecycle foundation; not yet wired to a UI or API.

## Purpose

Maintain separate, versioned configurations for Swing and Positional strategies. Parameter snapshots are immutable; lifecycle state and audit events are stored separately. A new parameter set always receives a new version.

## Lifecycle

`draft → pending_approval → approved → active → retired`

- Draft creation validates the configuration and records its creator.
- Submission and approval are explicit operations.
- Approval records the approving actor and timestamp.
- Activation is a separate explicit operation; passing tests never activates a strategy.
- Only one configuration per strategy family can be active at a time.
- A new version is created by copying an existing snapshot and applying a controlled parameter change. The prior version remains unchanged.
- Rollback explicitly reactivates a prior approved/retired version and retires the current active version.
- Invalid transitions and missing actor identities are rejected.

## Audit and storage

The SQLite registry stores configuration snapshots, current lifecycle state, approval/activation metadata and an append-only event history. Event records include actor, timestamp and transition type. The host application remains responsible for authenticating the actor, protecting the database, backups, retention and access controls.

The registry is a persistence foundation, not a multi-user service. It does not itself prove that an actor is the owner; callers must pass an authenticated identity. Database-level tamper resistance and signed audit events are future hardening work.

## Safety boundaries

- Global Risk Wall limits and family capital allocation are not editable through this registry.
- The registry does not calculate signals, run backtests, submit orders or activate strategies automatically.
- No approved strategy parameters are supplied by this implementation.
- Every changed version must undergo the previously approved backtest and paper-trading evidence gates before any later promotion decision.
- No live trading is authorised.

## Next work

1. Add API/service authentication and owner-only authorisation around lifecycle operations.
2. Add configuration diff and review views.
3. Bind backtest and paper-trading records to exact configuration IDs and versions.
4. Add database backup/migration and tamper-evident audit hardening.
5. Integrate the registry with a user interface only after the service boundary is defined.
