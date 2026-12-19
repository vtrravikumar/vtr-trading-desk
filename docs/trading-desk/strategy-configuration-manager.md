# Strategy Configuration Manager

**Milestone:** Trading Desk configuration foundation  
**Status:** Initial implementation slice  
**Scope:** Versioned strategy parameters for Swing and Positional families.

## 1. Design principles

- Strategy parameters are configurable data, not hard-coded constants.
- Swing and Positional configurations are independent.
- Every configuration has an immutable identity and integer version.
- A change creates a new version; it does not overwrite historical configurations or prior backtest results.
- Draft configurations can be edited. Approval and activation require explicit owner action and recorded metadata.
- The system must retain the prior approved version for rollback.
- The deterministic Risk Wall remains separate and authoritative. A strategy cannot loosen or override global capital, exposure, stop-risk, loss or drawdown limits.
- AI may recommend parameter changes but cannot approve, activate or promote them.
- Parameter changes trigger new backtests and the applicable validation gates; prior results remain linked to the exact configuration version.

## 2. Configuration contract

Schema: `schemas/v1/strategy-configuration.schema.json`

Each configuration records:
- strategy family: `swing` or `positional`
- configuration ID and version
- lifecycle status: draft, pending approval, approved, active or retired
- creation and owner-approval metadata
- optional parent version and change summary
- reference to the separately governed risk policy
- typed parameters with optional units, bounds and allowed values

Strategy parameters may include indicators, entry/exit conditions, filters, stop methodology and strategy-specific time stops. The schema intentionally does not prescribe unapproved trading values. Example values shown in discussion are illustrative only.

## 3. Global controls that are not strategy parameters

The following remain in the central, owner-approved Risk Wall / capital policy and cannot be changed through a strategy configuration:

- planned risk per trade
- aggregate open stop risk
- daily and weekly loss limits
- peak-to-trough drawdown limit
- maximum position notional
- maximum concurrent positions
- family capital allocation

Changing these controls requires a separate explicit owner decision and policy version.

## 4. Lifecycle

1. Create a draft configuration.
2. Validate schema, parameter types, bounds, uniqueness and prohibited overrides.
3. Run backtests against the exact configuration version.
4. Submit for owner approval with a change summary and evidence.
5. On explicit owner approval, record approver and timestamp.
6. Activate the approved version explicitly; never activate automatically after a passing backtest.
7. Retain all previous versions and their results. Rollback means activating a prior approved version, not rewriting history.

## 5. Validation implemented

The initial Python validator checks:
- valid strategy family and positive version
- risk-policy reference
- approval metadata for approved/active configurations
- activation timestamp for active configurations
- unique parameter keys
- value types and numeric bounds
- enumerated allowed values
- rejection of centrally governed risk/capital keys

The JSON Schema is checked by the existing schema CI. Synthetic unit tests cover the semantic validator.

## 6. Not yet implemented

- persistent configuration registry / database
- UI editor and comparison view
- approval and activation workflow/API
- immutable audit log and rollback controls
- binding backtest runs to configuration IDs and versions
- configuration diff and change-impact report
- strategy-specific approved baseline parameters

These are follow-on tasks. The current implementation is a validation foundation, not a functioning user interface or strategy execution engine.
