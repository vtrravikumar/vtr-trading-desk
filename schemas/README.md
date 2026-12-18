# Versioned Data Contracts

This directory contains the canonical JSON Schema contracts used at system boundaries.

## Versioning

- Schema files are immutable versioned contracts. A breaking change requires a new major schema directory (for example, `v2/`) and a migration plan.
- Additive optional fields may be introduced only when they do not change existing meaning or validation outcomes; update the schema version and compatibility notes.
- Every payload carries `schema_version`.
- Unknown fields are rejected (`additionalProperties: false`) unless a contract explicitly allows extension metadata.

## Contracts in v1

| Schema | Purpose |
|---|---|
| `instrument.schema.json` | NSE instrument identity and effective-dated listing/restriction state |
| `daily-market-record.schema.json` | EOD OHLC, volume and official traded value with provenance and permission reference |
| `eligibility-result.schema.json` | Eligible / ineligible / unresolved result and reason codes |
| `portfolio-snapshot.schema.json` | Read-only Investment Desk snapshot and reconciliation status |
| `evidence-record.schema.json` | Source evidence, publication/ingestion times, hash and quote verification |
| `research-judgement.schema.json` | Versioned Chief/Scout/Judge output; scores are descriptive features, not orders |

## Important semantic rules

- JSON Schema validates structure, not business truth. Deterministic application validation must enforce cross-field invariants.
- Missing or stale values are represented as null/unknown with explicit status; never coerce missing data to zero.
- `source_permission_status` and `usage_permission_id` are mandatory gates for automated market-data use.
- Portfolio snapshots belong to the Investment Desk and remain read-only. Imported quantities are not assumed reconciled.
- A research judgement cannot authorise a strategy, change a risk limit or place an order.
- Timestamps must be timezone-aware ISO 8601 values. Dates are ISO 8601 calendar dates.
- SHA-256 fields are lowercase hexadecimal digests of the exact source bytes/content specified by the producing adapter.

## Fixtures and tests

Synthetic examples live in `tests/fixtures/contracts/v1/`. They contain no broker credentials or personal portfolio data. Run the schema tests with:

```bash
python -m pip install -r requirements-dev.txt
python -m pytest
```
