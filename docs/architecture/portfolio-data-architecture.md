# Broker-neutral Portfolio Data Architecture

**Status:** Adopt for Investment Desk ingestion work  
**Introduced:** TD-018  
**Scope:** Read-only portfolio ingestion, reconciliation, valuation and analytics. This architecture does not grant broker order permissions.

## Decision

The Investment Desk is broker-neutral. Broker-specific reports, APIs and AI-generated analyses are input adapters only. They must normalize into a canonical portfolio model before persistence or analytics. Dashboard components and portfolio calculations must not branch on broker names.

HDFC SKY is the first supported provider because it is the owner's current source. It is not the system's canonical data model and must not be assumed to be the only provider.

## Layers

1. **Source adapters** — parse a specific provider format (PDF, CSV, API response) and identify its source and extraction method.
2. **Canonical normalization** — convert adapter output into stable, provider-independent records and units.
3. **Instrument identity resolution** — map provider symbols/ISINs to canonical instruments. Preserve raw identifiers and mapping provenance; never silently guess ambiguous matches.
4. **Validation and reconciliation** — validate quantities, arithmetic, statement totals, timestamps and consistency between sources.
5. **Persistence** — store immutable source observations and normalized snapshots, retaining provenance and confidence.
6. **Portfolio services** — calculate cost basis, valuation, P&L, allocation and exposure from canonical records.
7. **Dashboard** — render canonical portfolio services and disclose source, as-of time, freshness and confidence.

## Canonical concepts

- **Provider**: the institution or data publisher (for example, HDFC SKY, Zerodha, Groww, Upstox).
- **Source artifact**: a broker statement, broker-exported CSV, AI analysis, API response or manually supplied file. Store a content hash and safe metadata; do not store private source files unless explicitly required and approved.
- **Ingestion method**: PDF statement, CSV export, API, or AI-generated analysis. This is distinct from provider identity.
- **Portfolio account**: owner-controlled account at a provider; account identifiers must be minimised and protected.
- **Instrument**: canonical security identity, ideally ISIN plus exchange/asset type. Provider symbol and display name remain aliases, not canonical keys.
- **Position observation**: quantity and other holding facts reported by a source at an as-of time.
- **Cost-basis observation**: average acquisition cost or lot-level acquisition data, with method and provenance. Never infer it from market value.
- **Price observation**: price, currency, venue, as-of time, source and freshness.
- **Derived metric**: current value, invested amount, P&L and percentage calculated by VTR Trading Desk with a versioned calculation method.

## Provider adapter contract

Each adapter should expose a narrow interface equivalent to:

```text
providerId
sourceType
parse(input) -> ProviderPortfolioObservation
normalize(observation) -> CanonicalPortfolioImport
```

Adapters may differ in file layout and authentication, but must return the same canonical contract. Example adapter IDs:
- `hdfc_sky.statement_pdf`
- `hdfc_sky.ai_analysis_csv`
- `zerodha.holdings_csv`
- `upstox.portfolio_api`

Do not put provider-specific parsing inside dashboard code, portfolio analytics, or shared persistence logic.

## Provenance and confidence

Every imported fact must retain:
- provider ID and ingestion method;
- source artifact SHA-256 (where available);
- source as-of date/time and ingestion timestamp;
- raw identifier and resolved canonical instrument ID;
- source-reported versus VTR-calculated status;
- validation/reconciliation results and calculation/schema version.

Confidence is field-level, not just one label for the entire file:
- **Official provider record** — broker-issued statement/transaction/holding data.
- **Provider AI analysis** — AI-derived output from a broker interface; useful but not authoritative transaction evidence.
- **External market data** — source and timestamp must be explicit.
- **VTR calculated** — derived by deterministic, versioned calculations.

A provider AI average price may be used as a clearly labelled candidate cost-basis observation after validation and owner approval. It must not be relabelled as verified transaction cost.

## Reconciliation rules

- Preserve source observations; do not silently overwrite one source with another.
- Compare quantities and instrument identities across sources. Any mismatch is an exception requiring review.
- Calculate current value from quantity × price only when both fields share a compatible timestamp/source context; otherwise retain source-reported value separately.
- Recalculate P&L from accepted cost basis and selected valuation; compare with source-reported P&L as a validation signal.
- Keep statement valuation and AI-analysis valuation as distinct observations when their as-of times or prices differ.
- Ambiguous symbol-to-ISIN mappings fail closed and require review.
- Re-importing the same artifact is idempotent; a new artifact creates a new observation/snapshot rather than mutating history.

## Security and permissions

- All imports remain owner-authenticated and same-origin.
- Source files are processed in memory and not stored by default.
- No broker write scopes or order endpoints are introduced by portfolio ingestion.
- API integrations must be read-only and gated on current provider terms, entitlements and explicit owner approval.

## Acceptance criteria for new adapters

A new broker can be added by implementing an adapter and mapping its records to the canonical contract, without changing dashboard rendering or core analytics. Tests must include fixtures for the provider format, duplicate/idempotency behaviour, malformed and ambiguous identities, quantity and arithmetic reconciliation, provenance, and missing/stale timestamps.

## First application: HDFC SKY AI analysis CSV

The AI analysis CSV will be implemented as an HDFC-specific source adapter that emits canonical cost-basis and price observations. The importer and confirmation workflow will remain provider-neutral. Its average price is classified as **Provider AI analysis**, not official transaction history. It will be reconciled against the existing canonical positions and stored separately from the HDFC holding-statement observation.
