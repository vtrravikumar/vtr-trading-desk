# ADR-005: Decimal-safe Investment Ledger accounting

**Status:** Proposed for owner review; no schema or data migration authorised  
**Date:** 2026-12-26  
**Scope:** Investment Desk holdings, opening balances, transaction journal, cost basis, P&L and EOD valuation

## Context

The current Preview schema stores quantities, unit prices, charges, average cost and valuation amounts as SQLite `REAL`. The transaction API parses JSON numbers as JavaScript `Number`, and ledger replay performs floating-point arithmetic. This is convenient for display and analytics but is not an acceptable authoritative representation for an append-only financial ledger without an explicit precision contract.

Relevant tables include `portfolio_positions`, `portfolio_opening_balances`, `portfolio_cost_basis_observations`, `portfolio_transactions`, `portfolio_price_observations`, `portfolio_valuation_lines` and `portfolio_valuations`. A partial migration of only `portfolio_transactions` would leave mixed precision across the accounting path.

## Decision proposed

1. Persist INR money as integer paise (signed 64-bit integer), never binary floating point. Preserve the original source decimal string and currency where provenance requires exact source reproduction.
2. Persist quantity as an integer scaled-unit count with a baseline scale of 6 decimal places. Enforce instrument-specific quantity rules at the API boundary; do not silently round a legitimate fractional quantity. Before migration, verify supported NSE instrument/contract precision and corporate-action handling against the actual instrument universe.
3. Persist traded price and official EOD price as integer paise per unit. If a future instrument class requires finer-than-paise quotation, it needs an explicit currency/price-scale extension rather than implicit REAL.
4. Calculate trade notional using integer/rational arithmetic and a single documented rounding rule. Charges remain integer paise. Weighted-average cost is derived from integer total cost and scaled quantity; do not round the average cost on every replay step. Round only at defined presentation/settlement boundaries.
5. Keep unknown cost basis as NULL/unknown. Never convert unknown to zero during backfill, replay or display.
6. Treat all summary values as derived projections. Keep exact authoritative ledger inputs and deterministic replay; avoid storing independently editable totals.

## Migration strategy

- Add new integer columns alongside existing REAL columns; do not drop or rewrite old columns in the first migration.
- Build a deterministic, versioned backfill/verification process using decimal strings and explicit scales. SQLite REAL values may already contain binary approximation; migration must define how existing values are quantised and retain original source artifacts/values for audit.
- Produce per-row and aggregate reconciliation reports: row count, NULL count, min/max, quantity totals, invested value, realised P&L and EOD market value. Require exact match at the chosen display/settlement precision and document any irreducible legacy rounding.
- Dual-read only during a controlled compatibility period; new writes must have one canonical integer representation. Avoid dual-write ambiguity and define rollback before rollout.
- Do not backfill or migrate Production until separate explicit owner approval, verified backup restore rehearsal, reviewed migration, and an independently reconciled Preview rehearsal.
- Keep schema migration, data backfill, API switch-over and UI formatting as separate gates. Never mix a personal-data import with a code promotion.

## API and UI contract

- Accept decimal values as strings (e.g. `"123.45"`) for authoritative money/price inputs; reject exponent notation, excess scale and malformed values.
- Accept quantity as a decimal string under the instrument's allowed scale.
- Return exact decimal strings in accounting APIs. Convert to display-formatted strings only at the UI boundary.
- Idempotency keys remain unique and append-only. Reversals/corrections are new linked events, never edits.
- Keep NSE EOD, Upstox intraday observations and transaction prices distinct, each with source and timestamp.

## Required tests

- Decimal parsing: valid/invalid syntax, excess scale, leading/trailing zeros, large values and bounds.
- Arithmetic: buy, sell, partial sell, full exit, multiple buys, charges, weighted average, realised/unrealised P&L.
- Rounding: half-way cases, negative realised P&L, accumulated charges, no repeated intermediate rounding.
- Quantity: integer and allowed fractional quantities, sell boundary, corporate-action fractions if supported.
- Unknown cost basis: buys/sells do not manufacture realised P&L for unknown opening cost.
- Replay determinism: same ordered events always produce byte-identical decimal outputs.
- Migration: every row backfills, NULL remains NULL, legacy and integer values reconcile, rerun is idempotent.
- API compatibility: exact decimal strings survive request, D1 storage, replay and response without Number coercion.
- Cross-environment: Preview only until separate Production migration approval.

## Open decisions before implementation

- Verify instrument-specific quantity limits and fractional-quantity rules against the supported instrument universe; the baseline storage scale is 6 decimal places.
- Confirm maximum supported money/quantity bounds and SQLite integer overflow headroom.
- Confirm the exact rounding rule for per-unit derived cost, transaction notional and presentation.
- Decide whether legacy REAL backfill uses original source artifact decimals as authority where available, rather than the already-rounded REAL column.
- Inventory all numeric columns and all API/UI consumers before designing the additive migration.

## Acceptance gate

This ADR must be approved and the numeric contract/schema documented before migration code. Preview migration must be rehearsed against a copy/synthetic fixture and the existing 19-position snapshot must reconcile. Production remains untouched until separate approval.
