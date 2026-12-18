# M1.0 — Research Desk Contracts and Data Flow

**Status:** Contract foundation, first implementation slice  
**Date:** 2026-12-18  
**Scope:** Read-only Investment Desk and research-only Trading Desk.

## 1. Service boundaries

```mermaid
flowchart LR
  A[Permitted source files / owner exports] --> B[Ingestion adapters]
  B --> C[Raw immutable archive + hashes]
  C --> D[Schema and quality validation]
  D --> E[Canonical instrument / market data]
  D --> F[Investment portfolio snapshots]
  E --> G[Deterministic eligibility and research features]
  F --> H[Investment Desk analytics]
  E --> I[Research evidence store]
  I --> J[AI research workflow]
  J --> K[Schema-validated judgements]
  K --> L[Human review]
```

No path in this milestone connects an AI agent to broker credentials, portfolio mutation or order submission.

## 2. Contracts

Canonical v1 JSON Schemas are under `schemas/v1/`. Every payload is versioned. The schema is the structural contract; application-level validators must enforce cross-field and policy invariants.

- Instrument master: exchange identity, series/ISIN, instrument type and effective status.
- Daily market record: OHLC, volume, official traded value, source file hash, parser version and usage permission reference.
- Eligibility result: eligible/ineligible/unresolved, reason codes, 20-session window and permission status.
- Portfolio snapshot: Investment Desk only, source file hash, valuation timestamp, reconciliation status, positions and cash.
- Evidence record: publisher, publication/event/ingestion timestamps, content hash, quote verification and decision-time availability.
- Research judgement: agent role, model/prompt/task versions, fixed feature dimensions, evidence references and abstention/rejection status.

## 3. Source permission gate

A market-data adapter must not ingest production data unless a non-empty permission record is present and validated against the intended use. The v1 schema's `usage_permission_id` is a reference to a separate permission registry; it is not itself proof of permission. Fixture permission IDs are explicitly test-only.

The permission registry must eventually capture provider, legal entity/account, dataset, permitted purpose (internal research/backtest/paper), storage/retention, derived-data rules, redistribution restrictions, territory, validity dates, evidence/document reference and approval owner. An absent, expired or mismatched permission blocks automated ingestion.

## 4. Portfolio import

Manual CSV/XLSX import is the initial path while HDFC SKY read-only account entitlement is unverified. The import adapter must:
- Preserve original file bytes and SHA-256.
- Require explicit owner-initiated import.
- Map broker identifiers to the canonical instrument master.
- Preserve raw broker quantity and normalized quantity separately where unit conversions apply.
- Record import time, valuation time, source account alias and parser version.
- Mark snapshot unreconciled until quantities and totals are checked against the source statement.
- Never write back to the broker or modify holdings.

Unknown symbols, duplicate positions, missing quantities, conflicting corporate-action adjustments and unpriced holdings must be exceptions, not silently discarded or zero-filled.

## 5. Data-quality and time semantics

- All timestamps are timezone-aware ISO 8601. Persist UTC internally and retain original source timezone/offset.
- Market session date is the NSE trading date, not ingestion date.
- Preserve publication time separately from event time and ingestion time.
- Missing records differ from confirmed zero values.
- Corrections create new immutable source versions with links to superseded records.
- Schema validation precedes business validation; invalid records are quarantined.
- Eligibility is unresolved if source permission is not approved, data is stale/incomplete or restrictions cannot be determined.
- An eligibility result must never claim eligible if a mandatory reason code or critical exception remains.

## 6. AI output contract

AI outputs are untrusted. Validate the schema, evidence references, quote spans and fixed score ranges before storing normalized judgements. Model confidence labels are descriptive only; they are not calibrated probabilities. An agent may abstain. An agent cannot approve a strategy promotion, change risk limits, alter portfolio classifications or generate executable orders.

## 7. Current implementation status

Implemented in this first slice:
- Versioned v1 JSON schemas.
- Synthetic fixtures with no actual account or broker data.
- Pytest checks for schema validity and fixture conformance.
- GitHub Actions workflow to run the contract tests.

Not yet implemented:
- Production ingestion adapters or permission registry.
- NSE parser, 20-session calculation engine or ETF AUM freshness engine.
- Portfolio CSV importer/reconciliation.
- Cross-field business validators and audit persistence.
- Research evidence ingestion, model gateway or Chief/Scout/Judge workflows.

These are subsequent M1.0 work items; do not treat schema presence as a working connector or live data pipeline.
