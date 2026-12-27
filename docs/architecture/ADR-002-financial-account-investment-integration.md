# ADR-002 — Financial account and investment integration boundary

- **Status:** Proposed for owner review
- **Date:** 2026-12-26
- **Depends on:** ADR-001 — VTR Assets Desk household wealth architecture
- **Scope:** Architecture and data-contract boundary only. No runtime, schema, provider, credential, personal-data import or Production change is authorised.

## Context

VTR Assets Desk is the consolidated household wealth application. Its financial assets span bank accounts, cash, fixed deposits, listed securities, mutual funds, retirement accounts and insurance contracts. Some of these already have, or may later have, specialist accounting modules. The household layer must provide one coherent net-worth view without creating competing ledgers or counting the same money twice.

The current Investment Desk maintains the equity investment ledger and derives positions, cost basis and realised/unrealised P&L from opening balances and subsequent transactions. Its accounting model must remain authoritative for those positions.

## Decisions

### 1. Separate account containers from economic assets

Use the following conceptual distinction:

- **Financial account/container:** where an asset or balance is held (bank account, demat account, broker account, FD account, EPF member account, PPF account, NPS account, insurance policy).
- **Economic asset/holding:** the balance, deposit, security, fund units or contractual financial right that contributes to household wealth.
- **Transactions/events:** movements that change ownership, quantity, cash balance or contractual state.
- **Valuation observations:** dated measurements of the economic asset, never a transaction.

A container is not automatically an additional asset. If a demat/broker account contains securities already represented by Investment Desk positions, the household summary must count the positions once, not the account wrapper and positions together. Account-level cash may be counted separately only when it is not already represented elsewhere.

### 2. Source-of-truth ownership by module

| Financial class | Authoritative detail owner | Household integration |
|---|---|---|
| Listed equities and ETFs | Existing Investment Desk | Read-only aggregate of ledger-derived positions and their eligible dated valuations |
| Broker/demat cash | Investment Desk or explicitly designated cash ledger, once defined | Include only a separately identified cash balance; never infer it from securities value |
| Savings/current accounts | Assets Desk financial accounts | Dated balance observations and optional transaction history |
| Fixed/recurring deposits | Assets Desk deposit records | Principal, terms, accrual/maturity observations and lifecycle events |
| Mutual funds | Future specialist investment ledger, if/when introduced; until then Assets Desk holding records | Units and dated NAV observations; do not duplicate in multiple modules |
| EPF/PPF/NPS | Assets Desk retirement-asset records unless a dedicated module is approved | Dated statement/balance observations and contribution/withdrawal events where evidenced |
| Insurance | Assets Desk policy records | Record policy identity and terms separately from financial value; include only eligible surrender/maturity/vested value |
| Cash on hand | Assets Desk cash records | Dated owner-reported balance with source and confidence |

The household aggregation service consumes versioned, read-only module summaries through a common contract. It does not directly replay another module's transaction ledger or write into that module's tables.

### 3. Common household contribution contract

Each module contribution should expose, at minimum:

- stable source module and source record identifiers;
- household asset identity and owner/share attribution;
- asset class and liquidity classification;
- amount, currency and value type (current, historical cost, realisable, or other explicitly named measure);
- as-of date/time and observation/retrieval time where available;
- source/provenance, confidence/review status and freshness state;
- inclusion eligibility and an explicit exclusion/reason when not eligible;
- source version or calculation/valuation identifier for reproducibility.

The household layer stores a reference/snapshot of the contribution needed for reporting and audit. It must not reinterpret an unverified cost basis or stale market price as an approved current value.

### 4. Financial class semantics

**Bank and cash accounts**
- Record account identity, owner/share, institution and masked identifier; encrypt sensitive identifiers and account details under ADR-001.
- Store dated balance observations. A balance is not a transaction.
- Optional transaction history may be imported only with source provenance and explicit reconciliation rules.
- Transfers between household-owned accounts are linked as internal transfers and do not change consolidated net worth.

**Fixed and recurring deposits**
- Represent each deposit contract as its own asset record linked to the issuing bank/account.
- Preserve principal, start date, maturity date, rate/terms where supplied, payout/compounding method and source evidence.
- Record additions, partial withdrawals, premature closure, maturity and renewal as lifecycle events.
- Keep principal, accrued/contractual value, estimated premature-closure proceeds and actual maturity proceeds distinct. Do not assume a displayed accrued value equals cash currently withdrawable.
- A renewal closes or matures the old deposit according to evidence and creates/links a new deposit; it must not overwrite the old history.

**Listed equities and ETFs**
- Investment Desk remains the single accounting authority for quantity, opening balances, buys/sells, cost basis and realised/unrealised P&L.
- Household reporting consumes a read-only dated summary. It does not create shadow equity holdings or duplicate broker imports.
- Paper accounts, simulated positions and virtual capital are excluded from real household wealth.

**Mutual funds**
- Until a dedicated module exists, represent each folio/scheme holding once in Assets Desk, with units and dated NAV observations, source and statement provenance.
- If a specialist mutual-fund module is later introduced, migrate the authority boundary explicitly; do not run two independently editable ledgers for the same holding.
- Distinguish invested cost, current NAV value and realisable proceeds (including any known exit load/tax estimate if the model supports it).

**EPF, PPF and NPS**
- Represent each account/scheme as a retirement asset with its own contribution/withdrawal history where records support it.
- Preserve statement as-of date, employee/employer components where relevant, units/holdings where relevant, and source confidence.
- Do not infer a current balance by applying an assumed interest rate to an old statement unless that is explicitly labelled as a modelled estimate and kept separate from statement-backed values.
- NPS holdings should preserve scheme/fund-level details when available; account total and component values must not both be counted.

**Insurance**
- A policy is a contractual record, not automatically an asset equal to its sum assured.
- Store sum assured/cover, premium history, policy status and dates as policy attributes/events.
- Include a financial value in net worth only when a documented surrender value, vested value, maturity entitlement or other eligible economic value is available.
- Keep death cover and other protection benefits outside asset totals. Do not count projected/illustrative maturity figures as guaranteed current value.

### 5. Transfer, withdrawal and double-counting rules

- Internal transfers between Ravi/Pragati-owned household accounts are linked source and destination events; consolidated wealth is unchanged, though ownership allocation may change where a genuine ownership change is documented.
- Contributions to an investment are a cash outflow from one asset and an acquisition/increase in another; household wealth changes only by fees, taxes, market movement or other actual value differences, not by counting the contribution twice.
- Withdrawals, redemptions and maturity proceeds must be linked to the originating asset where possible.
- Broker cash and securities are separate economic components. Never include a broker account total and its component securities simultaneously.
- Retirement account totals and their underlying scheme holdings must not both be included.
- Joint ownership shares must sum to 100% where known. Unknown ownership is surfaced, not silently allocated.
- Currency conversion requires a dated FX observation and disclosed source; preserve original currency and amount.

### 6. Freshness and valuation selection

Every financial asset series has an explicit refresh policy and stale threshold. Use source as-of dates rather than import dates as the primary economic date. A newly imported old statement remains old data.

The household layer selects the latest eligible observation according to class-specific rules. It must not combine observations with incompatible value types or currencies. If no eligible observation exists, value is unknown. A stale observation may be displayed with a stale label but is not silently treated as current.

For holdings whose value is derived by a specialist module, the household view carries the source module's valuation identifier, as-of date, provenance and completeness state. A module total is not eligible when the module reports unresolved or incomplete valuation unless the household dashboard clearly labels it as partial and excludes it from authoritative net-worth totals.

### 7. Security and operational boundaries

- Apply ADR-001 encryption and data-classification requirements to account identifiers, statements, policy numbers, balances and transaction details.
- Use masked identifiers in ordinary UI and logs; reveal full sensitive values only when required by an authorised owner action.
- No bank, broker, mutual-fund, retirement or insurance provider connection is implied by this architecture.
- Imports are user-supplied, reviewable and provenance-preserving unless a provider integration is separately approved.
- No credential storage, provider activation, automatic retrieval, Production migration or personal-data transfer is authorised by this ADR.
- AI may explain balances, maturity schedules and changes from approved stored data; deterministic services calculate values, reconcile transfers and enforce inclusion rules.

## Consequences

- The household dashboard can consolidate heterogeneous financial assets without creating duplicate accounting systems.
- Existing equity accounting remains intact and can be consumed as a module contribution.
- Bank balances, deposits, retirement assets and insurance values can use different evidence and freshness rules.
- Mutual funds can start with a simple single-owner ledger and later move to a specialist module through an explicit migration.
- Integration requires stable source identifiers, dated value types, completeness flags and reproducible snapshots.

## Acceptance gates before implementation

1. Owner approves this module authority boundary and class semantics.
2. A canonical contribution schema is specified and versioned.
3. Each financial class has explicit eligible value types, freshness rules and liquidity classification.
4. Transfer and component double-counting scenarios have deterministic tests.
5. Equity household totals reconcile exactly to Investment Desk eligible summary outputs.
6. Unverified, stale, incomplete and unknown values remain visibly distinct.
7. Encryption/key-management design and environment isolation are reviewed under ADR-001.
8. No Production schema, personal-data transfer or provider activation occurs without separate explicit approval.
