# A3 — Ozone Greens real-estate workbook reconciliation and import design

- **Source:** owner-provided `Total Cost (3).xlsx`
- **Property:** Ozone Greens apartment, Perumbakkam, Chennai (owner-confirmed label)
- **Inspection date:** 2026-12-28
- **Status:** Source inspection complete; no import executed.
- **Mapping version:** `real-estate-workbook-v1`
- **Scope:** Mapping and reconciliation only. No Production D1/R2 writes or configuration changes.

## Workbook structure and treatment

| Sheet | Source content | Canonical treatment |
|---|---|---|
| TCO | One total-cost figure | Derived historical summary only; never a valuation |
| Base Cost | Payment schedule, taxes, property charges, fit-out work, electrical fittings, appliances and furniture | Preserve payment schedule as source evidence; map each actual cost line to acquisition/setup expense or a separately tracked linked asset after review |
| Maintainance | CAM/maintenance amounts, periods, payment status and remarks | Expense records; distinguish recurring CAM from one-time charges |
| Electricity | Bill references, billing periods, meter readings, consumption, invoice amount, payment date/status and payment channel | Electricity expense records with meter observations and bill-period metadata |
| Utilization | Appliance quantities, estimated hours, wattage and calculated consumption | Assumption/configuration data only; not actual bills or meter observations |
| Yearly Summary | Cached yearly electricity aggregations | Derived reconciliation view; do not import as additional expenses |

## Workbook totals as currently calculated

These are workbook figures, not independently certified property costs or current values.

| Measure | Workbook amount |
|---|---:|
| Base Cost sheet total (E40) | ₹98,30,415 |
| Maintenance summary (D3) | ₹3,60,524 |
| Electricity summary (G2) | ₹2,29,841 |
| TCO summary | **₹1,04,20,780** |

The TCO formula equals the three displayed summary figures above. Preserve the source figure as a reported total with its formula lineage; do not treat it as a market value or silently replace it with a recomputed total.

## Reconciliation exceptions requiring owner review

### 1. Base Cost payment schedule and rounded acquisition basis — owner clarified

- The payment schedule subtotal at E24 is ₹78,90,101.
- E25 contains ₹1,00,000 labelled “Misc”.
- Together these make ₹79,90,101. The owner confirms that E26's ₹80,00,000 “Rounding off” is the rounded summary of these amounts, **not an additional ₹80 lakh cost**.
- Treat E24 + E25 as the underlying source detail and E26 as its rounded presentation/summary. They must never be added together as separate costs. The rounded ₹80,00,000 is not a new transaction.
- E40 is ₹98,30,415 and is calculated from E26:E39. For the workbook's reported Base Cost total, this means the rounded ₹80,00,000 acquisition basis plus the subsequent fit-out / asset lines in E27:E39. Preserve the source formula lineage and avoid counting the E24/E25 detail again.
- Electrical fittings, appliances and furniture should be separately identifiable and tracked as linked asset/component records rather than being indistinguishably buried in the property record. Keep their original cost contribution in the historical workbook reconciliation, but prevent double-counting in consolidated net worth when they have their own asset valuations.

### 2. Maintenance summary omits populated rows

- D3 sums only D5:D28 and reports ₹3,60,524.
- Populated amount rows D5:D33 sum to ₹3,88,760.
- The difference is ₹28,236, comprising the amounts in rows 29–33, including the one-time SWT share.
- Rows 29–33 have month labels but no explicit dates. Row 34 has a 2026 year marker and “Jan” but no amount.
- Preserve every populated row and its original date/period/remarks/status; do not infer missing dates or silently repair the formula.

### 3. Electricity history

- G2 reports ₹2,29,841 and sums invoice amounts in G4:G104.
- There are 37 rows with numeric invoice amounts (rows 4–40); row 41 contains a period and meter values but no invoice amount.
- Preserve the raw starting/ending meter readings and the calculated consumption separately. Do not create an expense amount for the incomplete row.
- Several invoice dates appear inconsistent with their billing periods or sequence. Row 36 contains a date in year 3026. Treat these as source exceptions; do not silently correct them.
- The Yearly Summary is cached output from a QUERY-style formula and should be recomputed from accepted bill records in the application, not imported as independent facts.

### 4. Utilization assumptions

- Utilization contains appliance-level estimates, not measured consumption.
- Keep it separate from actual electricity billing. Any future appliance inventory linkage must be explicit and must not add estimated usage to actual billed expense.

## Proposed property data model mapping

Use the existing `household_assets` identity with `module='real_estate'`; do not create a second household or property ledger.

### Property identity
- One canonical property asset for the apartment.
- Encrypted property address and sensitive identifiers.
- Non-sensitive display label and lifecycle state.
- Property type, configuration, floor, area, purchase/booking date, possession date and title/registration details only when supplied and reviewed.
- Effective-dated ownership allocations; do not infer shares from the workbook.

### Acquisition and capital improvements
- Store original payment-schedule rows as source-preserving acquisition events / cost entries, with source sheet and row.
- Separate acquisition charges, taxes, legal/registration charges and capital improvements using explicit categories.
- Preserve source description, amount, currency, tax component, source row and review status.
- Ambiguous entries remain `needs_review`; no guessed mapping or deduplication.

### Linked electrical, furniture and appliance assets
- Track electrical fittings, furniture and appliances as distinct asset/component records linked to the Ozone Greens property, rather than merging their identities into the property record.
- Preserve each item's available description, acquisition cost/date, category and evidence provenance; fields absent from the workbook remain unknown.
- Keep fixed electrical fittings distinct from movable appliances/furniture where the source supports that distinction. Do not infer item-level detail where the workbook only provides a grouped amount.
- If an item is separately valued in the consolidated asset view, exclude that same value from any property-level valuation roll-up to prevent double-counting. Historical property cost reconciliation may still show the original source expenditure with clear linked-asset attribution.

### Operating expenses
- Historical maintenance/electricity backfill remains an owner decision: either enter the available historical rows once as individual expense records, or retain the workbook as a historical reference and start application tracking from January 2027. Do not backfill until the owner explicitly chooses.
- If backfilled, preserve original source row, period label, amount, payment status, remarks, invoice/bill reference and source exceptions. Missing or ambiguous dates remain unresolved and visible for owner review.
- Going forward, create a normal expense entry for each maintenance charge and each electricity bill when it is received/paid. Support monthly, bimonthly and other actual billing frequencies; do not hard-code a monthly schedule or manufacture expected bills.
- Keep bill period, invoice date, due/paid state, payment date, amount, meter start/end, consumption and unit rate as distinct fields.
- Expense corrections should be append-only adjustments or superseding records, not destructive edits to historical source facts.

### Evidence
- Evidence documents use the existing private encrypted asset-evidence workflow and can be linked to multiple records.
- Store only synthetic test data in GitHub fixtures. Do not commit this workbook or its personal contents.

### Valuation and liabilities
- Historical acquisition cost, estimated current market value and estimated realisable value are separate.
- No property valuation is present in this workbook. Initial market and realisable values must therefore remain unknown/not assessed.
- No property loan or liability information is supplied in this workbook. Do not infer a zero balance.
- Future valuation observations are dated, sourced, confidence-labelled and append-only.

## Initial setup and ongoing operating sequence

This workbook is a one-time historical reference, not a recurring feed. Do not build a dedicated workbook importer for the first Real Estate release.

1. Provide a guided one-time property setup flow to capture the property identity, ownership and acquisition basis.
2. Backfill all available historical maintenance and electricity rows once as source-preserving expense entries. Preserve original workbook row identity, period labels, amounts, payment state, remarks, invoice references, billing periods and meter readings; do not infer missing dates or silently repair anomalies. Flag exceptions for owner review and reconcile accepted totals against the source workbook before Production acceptance. Future bills are entered through the normal expense workflow.
3. Separately register only electrical fittings, furniture and appliances that can be identified from reviewed source detail, linking each to the property. Do not fabricate item-level records from grouped amounts.
4. Treat the ₹80,00,000 “Rounding off” entry as the rounded presentation of E24 + E25, per owner confirmation; never add it as a separate cost.
5. Going forward, record each maintenance charge and electricity bill as a normal expense entry at its actual billing frequency (monthly, bimonthly or otherwise), with bill period, due/paid status, payment date and evidence where available.
6. Keep meter readings and consumption as separate electricity details. Do not treat Utilization estimates as actual billed consumption.
7. Reconcile source totals and exceptions before any Production entry; test setup and recurring expense workflows with synthetic data, then run full CI.
8. No Production setup or historical data entry until separately approved by the owner.

## Historical operating-expense backfill

The owner has decided to backfill the available historical maintenance and electricity records from the Ozone Greens workbook into VTR Asset Desk. This is a one-time historical data-entry exercise, not an ongoing workbook importer. Preserve the source sheet and row reference for each imported record, retain source period labels and raw values, and mark uncertain or anomalous rows for review. Backfill must be idempotent so a retry cannot duplicate a source row. Reconcile row counts and amounts by category against the workbook, explain the maintenance formula/range difference, and flag the anomalous electricity date and incomplete meter-only row. Do not silently correct dates, infer amounts or mark questionable records accepted. Future maintenance and electricity bills use ordinary expense entry.

### Workbook row mapping baseline

- Maintenance: preserve populated amount rows D5:D33 (29 source rows) under the exact source sheet name `Maintainance`. The workbook's displayed formula total of ₹3,60,524 sums D5:D28 only; the populated D5:D33 amount rows sum to ₹3,88,760. The ₹28,236 difference must be explained in reconciliation, not discarded or silently adjusted. Rows 29–33 have month labels but no explicit dates; retain the labels as period text and leave dates unknown. Row 34 is a year/month marker with no amount and is not an expense.
- Electricity: preserve the 37 rows with numeric invoice amounts in G4:G40 under source sheet `Electricity`. The workbook summary G2 is ₹2,29,841. Row 41 has a period and meter values but no invoice amount; do not create a zero-value expense. Keep it as an explicit incomplete source exception for review.
- Electricity row 36 contains an apparent year 3026 date. Preserve the source value and mark it for review; do not silently rewrite the year.
- The mapping identity is `ozone-workbook-v1`; idempotency is keyed by property, exact source sheet, source row number and mapping version.
- The cached Yearly Summary is a derived worksheet and is not a second source of expense records. Recompute summaries from accepted expense records in the application.


## Cost nature and one-time setup expenditure

- Each expense has an explicit cost nature: `operating` for recurring maintenance/utilities and similar bills, `one_time` for non-recurring property costs, or `capital_improvement` for qualifying improvements.
- This distinction is separate from expense category and is preserved when an expense is corrected through a superseding record.
- Use one-time entries for reviewed historical property setup charges that are not represented as separate linked assets. Register furniture, appliances and electrical fittings as distinct linked components when item-level identities are available; do not count the same expenditure twice.
- The default for existing and newly recorded bills is `operating`; the owner selects `one_time` or `capital_improvement` when appropriate.

## Implemented first-slice application workflows

- Property register cards open a dedicated property detail page.
- The detail page displays property identity, acquisition basis, effective ownership split, linked components, property expenses and linked evidence documents.
- Evidence can be uploaded, downloaded and unlinked from the property detail page; unlinking removes only the relationship and retains the original encrypted document.
- Property, component and expense records expose explicit `needs_review`, `accepted` and `rejected` review decisions. Expense review decisions are append-only events; property/component status updates and audit entries are committed atomically.
- Payment-status event history is displayed on the property detail page, including effective date and encrypted notes after authenticated decryption.
- Components are separate `household_assets` records with an encrypted details envelope and a `part_of_property` link. Their historical acquisition cost is not a current valuation.
- Component creation is authenticated, validated and audited; new components begin in `needs_review`.
- Property creation requires explicit Ravi and Pragati ownership shares totalling 100%; Ozone Greens is owner-confirmed at 50% each.

## Non-goals for the first implementation slice

- No dedicated workbook importer or recurring workbook synchronisation.
- No property market-price scraping or automated valuation.
- No loan assumptions or liability creation.
- No automated appliance consumption calculation from Utilization.
- No Production data writes in the design milestone.
