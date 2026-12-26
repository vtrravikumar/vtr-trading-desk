# ADR-003 — Canonical household contribution contract

- **Status:** Proposed for owner review
- **Date:** 2026-12-26
- **Depends on:** ADR-001 (household wealth architecture) and ADR-002 (financial account and investment integration boundary)
- **Scope:** Logical contract and aggregation rules only. No runtime, schema, migrations, provider, personal-data import or Production change is authorised.

## Context

VTR Assets Desk needs to consolidate assets and liabilities maintained by different modules without taking ownership of their specialist ledgers. The Investment Desk, future financial-account workflows, jewellery and real-estate records will have different internal schemas, valuation methods and refresh cadences.

A stable contribution contract is required so that the household layer can consume dated, traceable, comparable facts while preserving each module as the authority for its own records. The contract must prevent duplicate inclusion, incompatible valuation aggregation and accidental promotion of stale or unverified values.

## Decision

Adopt a versioned, module-neutral **Household Contribution** contract. A contribution is a read-only statement by an authoritative source module about one household economic asset or liability, for a specified value type and effective time. It is not a transaction, a new source ledger, or permission for the household layer to edit the source record.

### 1. Contract envelope

Every contribution has these logical fields:

| Field | Required | Meaning |
|---|---:|---|
| contract_version | Yes | Version of the contribution schema, initially 1 |
| contribution_id | Yes | Stable identifier for this exact contribution snapshot |
| source_module | Yes | Authority such as investment, assets_financial, jewellery, real_estate |
| source_record_type | Yes | Type of authoritative record |
| source_record_id | Yes | Stable identifier in the source module |
| household_asset_id | Conditional | Stable household identity linking representations of the same economic asset |
| record_kind | Yes | asset or liability |
| asset_class | Yes for asset | Controlled class such as cash, deposit, equity, mutual_fund, retirement, insurance_value, precious_metal, diamond, real_estate, vehicle, other |
| liability_class | Yes for liability | Controlled class such as mortgage, vehicle_loan, personal_loan, credit_card, other_debt |
| ownership | Yes | One or more owner identifiers and shares, or explicit unknown |
| value_observation | Yes | Amount, currency, value type, effective/as-of time and source observation identifier |
| provenance | Yes | Source kind, evidence reference, source timestamp and import/retrieval timestamp |
| quality | Yes | Confidence, review state, completeness and exception codes |
| freshness | Yes | Refresh policy, last observed/reviewed, next due and state |
| eligibility | Yes | Whether this observation may enter an authoritative total, with reason |
| liquidity | Yes for asset | liquid, near_liquid, illiquid or unknown, plus optional explanation |
| currency_basis | Yes | Original currency and any conversion observation used |
| source_version | Yes | Source ledger revision, snapshot ID or calculation version |
| created_at | Yes | When the contribution snapshot was created |

A module may publish multiple observations for the same source record when value type or effective date differs. The combination must remain unambiguous.

### 2. Value observation semantics

Each value observation must carry amount, currency, value type, as-of date/time, observed-at time, source observation ID, method and gross/net basis. Amounts use exact decimal strings, never binary floating point, with centralised precision and rounding rules.

Supported initial value types:
- current_market
- statement_balance
- contractual_accrued
- historical_cost
- realisable
- surrender_value
- maturity_entitlement

Do not compare, select or sum values with different value types as if they were equivalent. Historical cost is not current value. A contractual accrued FD balance is not necessarily premature-closure proceeds. Insurance sum assured is not an eligible asset value. Realisable value is not silently substituted for current market value.

Use exact decimal arithmetic. If stored as minor currency units, the currency exponent must be respected. If stored as decimal strings, parsing and rounding rules must be centralised and tested. Never use JavaScript floating-point arithmetic for authoritative money totals.

### 3. Ownership representation

Ownership contains owner ID, exact share, basis (legal, beneficial, reported or unknown) and optional protected evidence reference.

For known ownership, shares across owners must total exactly 100% after documented precision/rounding. Unknown ownership is represented explicitly and excluded from owner-specific allocation until resolved; it must not be assigned to Ravi by default.

Consolidated household totals include the economic asset once regardless of the number of owners. Owner-specific views allocate according to recorded shares. Do not sum owner allocations on top of the consolidated total.

### 4. Provenance, confidence and review state

Keep these independent.

**Provenance/source kind:** official_statement, broker_statement, provider_observation, owner_manual, workbook_import, third_party_appraisal, derived_calculation, other.

**Confidence:** verified, high, medium, low, unknown.

**Review state:** unreviewed, reviewed, reconciled, rejected, superseded.

A record may be statement-sourced but unreviewed. A derived calculation does not become verified merely because arithmetic succeeded. Review preserves reviewer, review time and evidence/decision reference. A correction appends a new observation or review event; it does not rewrite source history.

### 5. Completeness, exceptions and eligibility

Quality includes completeness (complete, partial, incomplete or unknown), stable exception codes, unresolved identity/ownership/quantity/price indicators and reconciliation status/difference where meaningful.

Eligibility is explicit and machine-readable:
- eligible: may enter the corresponding authoritative household total under the selected policy;
- partial_only: may appear in a clearly labelled informational view but not authoritative totals;
- excluded: must not enter totals;
- reason_code: required whenever not eligible;
- policy_version: rule set used to decide eligibility.

Eligibility is derived from class policy, quality, freshness, source authority and review state. Owner review may resolve exceptions, but cannot override hard rules such as incompatible value type, duplicate source identity or missing amount.

Unknown value, zero value and excluded value are distinct states. Missing amount must never be encoded as zero.

### 6. Freshness and cadence

Each contribution carries cadence (event_driven, monthly, quarterly, half_yearly, annual, on_demand or provider_driven), last_observed_at, last_reviewed_at, next_review_due_at, stale threshold or class policy reference, and state (fresh, due, stale or unknown).

A new import does not make an old source statement fresh. observed_at and as_of remain distinct. Freshness is evaluated against the source class policy and current time. A stale observation can remain visible with a stale marker but must not silently qualify as current.

### 7. Currency and conversion

Preserve original amount and currency. A converted amount must identify target currency, FX rate and pair, FX source and observation ID, FX effective/as-of time, conversion method and rounding rule.

Do not use today's FX rate to rewrite historical converted values. For household net worth, use a documented common reporting currency (initially INR) and explicit dated conversion policy. If a valid conversion is unavailable, show original-currency value separately and mark its INR contribution unknown rather than inventing a rate.

### 8. Aggregation rules

The household aggregation service:
1. Reads contributions from authoritative source modules; it does not replay or mutate their ledgers.
2. De-duplicates by stable economic identity and source authority. A broker account wrapper, its securities and a provider mirror cannot all be counted as independent assets.
3. Selects one eligible observation per economic asset, value type and reporting as-of policy.
4. Sums only compatible value types in the common reporting currency.
5. Calculates gross assets and liabilities separately, then net worth as assets minus liabilities.
6. Keeps partial, stale, unknown and excluded amounts visible in coverage/exception reporting without silently adding them to authoritative totals.
7. Preserves a reproducible household snapshot with contribution IDs, policy version, calculation time and source module versions.
8. Separates transaction/cash-flow movement from valuation movement only where source evidence supports the attribution.
9. Prevents internal transfers, investment contributions, redemptions, maturity proceeds and ownership changes from creating artificial wealth.
10. Does not include paper capital, simulated positions or unexecuted orders in real household wealth.

The system must define the household reporting as-of policy (for example, latest eligible observation within each class-specific freshness window). It must not pretend asynchronous asset observations are all from the same instant; the dashboard must disclose the range or per-class as-of dates.

### 9. Security and privacy

- Contribution payloads must not expose raw bank/account identifiers, policy numbers, full property addresses or sensitive document content to generic aggregation logs.
- Use stable opaque identifiers and masked display labels in the household layer.
- Sensitive values and provenance references follow ADR-001 application-layer encryption and key-management requirements.
- Aggregation APIs return only fields required by the household view.
- AI receives only minimum authorised, redacted data needed to answer a question and cannot alter contribution eligibility or source records.

## Illustrative logical payload

The following is a shape illustration, not a final wire format or a real record. Production schema must use validated types, enumerations, size limits and explicit nullable/optional rules.

~~~json
{
  "contract_version": 1,
  "contribution_id": "contrib_example_001",
  "source": {
    "module": "assets_financial",
    "record_type": "fixed_deposit",
    "record_id": "opaque_source_id",
    "source_version": "deposit-ledger-v1"
  },
  "household_asset_id": "opaque_household_asset_id",
  "record_kind": "asset",
  "asset_class": "deposit",
  "ownership": {
    "state": "known",
    "allocations": [
      { "owner_id": "owner_ravi", "share": "1.0", "basis": "reported" }
    ]
  },
  "value_observation": {
    "observation_id": "observation_example_001",
    "amount": "1050000.00",
    "currency": "INR",
    "value_type": "contractual_accrued",
    "as_of": "2026-12-25",
    "observed_at": "2026-12-26T08:00:00+05:30",
    "method": "issuer_statement"
  },
  "provenance": {
    "source_kind": "official_statement",
    "evidence_ref": "encrypted_object_reference",
    "imported_at": "2026-12-26T08:10:00+05:30"
  },
  "quality": {
    "confidence": "high",
    "review_state": "unreviewed",
    "completeness": "complete",
    "exception_codes": []
  },
  "freshness": {
    "cadence": "monthly",
    "last_observed_at": "2026-12-26T08:00:00+05:30",
    "last_reviewed_at": null,
    "next_review_due_at": "2027-01-26T08:00:00+05:30",
    "state": "fresh"
  },
  "eligibility": {
    "state": "eligible",
    "reason_code": null,
    "policy_version": "household-eligibility-v1"
  },
  "liquidity": {
    "class": "near_liquid",
    "notes": "Subject to deposit terms and premature-closure conditions"
  }
}
~~~

This example illustrates field grouping only. Eligibility for a fixed deposit must be determined by the approved value policy and whether the chosen value type is appropriate for the requested household total; it must not be inferred solely from this example.

## Acceptance scenarios

Deterministic tests must cover at least:

1. One equity holding represented by Investment Desk and a broker account mirror contributes once.
2. A demat account wrapper does not add value on top of its underlying securities.
3. A bank-to-bank internal transfer changes account balances but not consolidated household wealth.
4. A deposit renewal preserves matured/closed deposit history and creates a distinct new deposit.
5. An FD contractual accrued balance and premature-closure realisable amount remain separate value types.
6. Insurance sum assured is excluded from asset totals while an eligible surrender value may be included.
7. EPF/NPS account totals are not double-counted with component scheme holdings.
8. A stale statement imported today remains stale according to its source as-of date.
9. Missing amount is unknown, not zero; partial valuation is not silently promoted to complete.
10. Unverified cost basis does not prevent a separately valid market value from being shown, but it prevents unsupported P&L claims.
11. Joint ownership allocates owner views while consolidated household wealth counts the asset once.
12. Foreign-currency assets without an eligible FX observation remain outside authoritative INR totals and appear in exceptions.
13. Re-running aggregation with the same source versions, policy version and as-of cutoff produces the same snapshot.
14. Paper accounts and simulated positions are excluded from real wealth.
15. Sensitive fields are absent from logs and generic aggregation responses.

## Consequences

- Specialist modules retain authority for their own accounting while the household layer has a consistent read-only integration surface.
- The household dashboard can explain exactly which source observations and policies produced a total.
- The contract introduces explicit versioning, quality and eligibility semantics; adapters must be maintained when source modules evolve.
- Asynchronous observations require clear as-of disclosures rather than a misleading single timestamp.
- Financial aggregation becomes reproducible and testable before real household data is imported.

## Acceptance gates before implementation

- Owner approves contract semantics and class-specific value policies.
- The contribution schema is converted into a versioned machine-readable contract with strict validation.
- Every source module has a documented adapter and stable identity mapping.
- Duplicate, transfer, ownership, stale, partial, currency and insurance scenarios pass deterministic tests.
- Investment Desk contribution reconciles exactly to its eligible read-only summary.
- Encryption and key-management design is reviewed under ADR-001.
- Preview-only synthetic integration tests pass before any personal data is imported.
- Production schema, personal-data transfer and provider activation remain separately gated by explicit approval.
