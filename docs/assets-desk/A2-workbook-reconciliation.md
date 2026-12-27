# A2 — Jewellery workbook reconciliation snapshot

- **Source:** `Jewellery Details(3).xlsx`
- **Mapping version:** `jewellery-workbook-v1`
- **Inspection date:** 2026-12-27
- **Status:** Source inspection complete; import not yet executed.
- **Purpose:** Record exact source counts and known reconciliation differences before Preview import.

## Sheet treatment

| Sheet | Populated item rows | Treatment |
|---|---:|---|
| Diamond | 3 | Current holdings |
| Gold | 24 | Current holdings; includes 1 SafeGold digital-gold interest |
| Silver | 21 | Current holdings; includes 1 SafeGold digital-silver interest |
| Exchanged | 17 | Historical only; exclude from active holdings |
| Summary | — | Historical household snapshot; not an additional asset list |

The active register therefore contains **48 source rows**: **46 physical items** and **2 digital precious-metal interests**. The physical breakdown is 3 diamond, 23 gold and 20 silver items.

## Source-derived purchase amounts

All amounts below are calculated from item-level source rows, not current market valuations.

| Category | Item rows | Physical item purchase total | Digital interest purchase total | All item rows |
|---|---:|---:|---:|---:|
| Diamond | 3 | ₹2,196,111.42 | — | ₹2,196,111.42 |
| Gold | 24 | ₹1,196,648.90 | ₹116,063.00 | ₹1,312,711.90 |
| Silver | 21 | ₹142,976.49 | ₹12,000.00 | ₹154,976.49 |
| **Total** | **48** | **₹3,535,736.81** | **₹128,063.00** | **₹3,663,799.81** |

AED-denominated purchase amounts and historical INR equivalents must remain separate source facts. Do not convert them again or overwrite original amounts during import.

## Reconciliation against the workbook Summary sheet

The Summary sheet is dated **2026-01-03** and reports item-category purchase values:

- Diamond: ₹2,196,111.423 — matches the Diamond item rows within rounding.
- Gold: ₹1,196,648.896 — matches the **physical Gold rows**. The SafeGold digital-gold row (₹116,063) is additional and excluded from that Summary figure.
- Silver: ₹114,082.49 — does **not** match the Silver physical item rows (₹142,976.49). The item-level rows are higher by **₹28,894.00**. The SafeGold digital-silver row (₹12,000) is also excluded from the Summary figure.

The Summary's total purchase value of ₹3,506,842.809 is consistent with its own category figures, but is ₹28,894 below the current physical item-row sum of ₹3,535,736.81. Do not adjust item values to force agreement. Preserve the difference as an explicit reconciliation exception for owner review.

## Recorded weights and quality boundaries

- Gold sheet total recorded weight is 227.5464 g, including 8.0224 g digital gold. Physical gold recorded weight is therefore 219.5240 g.
- Silver sheet total recorded weight is 1,660.74 g, including 51 g digital silver. Physical silver recorded weight is therefore 1,609.74 g.
- Diamond stone carat total is 10.21 ct; the separate recorded metal-setting weights total 47.493 g.
- The workbook's `GM` values do not establish gross or net metal weight. Preserve as recorded weight with unspecified basis unless another source explicitly establishes the basis.
- Missing silver purity remains unknown. Do not infer fineness from brand, item description or purchase rate.
- The workbook's Current price / Difference columns are undated historical snapshots. Do not load them as current valuations.
- Ownership is not established by the workbook rows. Do not assign owner shares without review.
- `Bill = Yes` is a workbook assertion, not proof that a bill file has been securely matched. Bill evidence and certificate evidence must be matched separately.

## Import acceptance gates

1. Preview parser must reproduce the 48/17 row counts and the purchase totals above.
2. Exchanged rows must not create active holdings.
3. Digital gold and digital silver must not contribute to physical weight totals.
4. Summary must remain a reconciliation artifact, not an importable asset sheet.
5. The ₹28,894 Silver difference must remain visible and unresolved until supported by source evidence.
6. No Production D1 writes or Production configuration changes are part of this work item.
