# A4 — Initial fixed-deposit and ULIP records

- **Status:** Initial source capture; owner-confirmed bank correction applied; statement reconciliation pending
- **Captured:** 2026-12-30
- **Scope:** Facts transcribed from the owner's screenshots. This document is not a Production D1 import and does not authorise inferred FD principal, compounding, tax treatment or unsupported returns.

## ICICI Flexi Fixed Deposits

Source: owner's fixed-deposit overview screenshot captured 2026-12-30. The owner has confirmed that the three deposits are **ICICI Flexi FDs** (not HDFC FDs). The screenshot itself shows three ongoing deposits and a combined current balance of INR 14,123,507.

| Field | FD 1 | FD 2 | FD 3 |
|---|---:|---:|---:|
| Bank / product | ICICI Flexi FD | ICICI Flexi FD | ICICI Flexi FD |
| Start date shown | 2025-12-10 | 2026-03-26 | 2026-03-26 |
| Displayed deposit name | Standard F.. | Linked Fixed Deposit | Linked Fixed Deposit |
| Contractual rate shown | 6.60% p.a. | 6.25% p.a. | 6.25% p.a. |
| Current balance shown | INR 3,564,473 | INR 5,969,863 | INR 4,589,171 |
| Accrued interest shown | INR 247,696 | INR 284,996 | INR 219,083 |
| Maturity amount shown | INR 3,989,461 | INR 6,445,167 | INR 4,954,543 |
| Maturity date shown | 2027-12-11 | 2027-06-26 | 2027-06-26 |
| Auto-renewal / top-up | Not visible | Not visible | Not visible |

### Reconciled screenshot totals

- Current balance: **INR 14,123,507**
- Accrued interest displayed: **INR 751,775**
- Maturity amounts: **INR 15,389,171**

These are arithmetic sums of the three displayed rows. The screenshot does not establish whether current balance already includes accrued interest, nor does it disclose original principal, compounding convention, payout method, account ownership, tax/TDS details or premature-closure value. Do not add accrued interest to current balance unless a bank statement establishes that it is excluded.

FD reference/account identifiers are intentionally not reproduced in source control; capture them only in encrypted application fields if needed.

## HDFC Life — HDFC SL CREST ULIP

Source: owner's HDFC Life policy dashboard screenshots captured 2026-12-30.

| Field | Displayed value |
|---|---:|
| Product | HDFC SL CREST |
| Policy status | In Force / Active |
| Policy reference shown | 2344 1126 |
| UIN | 101L064V03 |
| Policy start date | 2021-02-11 |
| Maturity / end date | 2031-02-11 |
| Policy tenure | 10 years |
| Premium payment term | 5 years |
| Premium frequency | Annually |
| Annual premium | INR 300,000 |
| Premiums paid | 5 out of 5 |
| Total invested amount shown | INR 1,500,000 |
| Current fund value | INR 2,199,595 |
| Sum assured | INR 3,000,000 |

The policy reference should be stored encrypted in the application, not exposed in public logs or source control. The value above is included here only as the masked/partial identifier displayed in the supplied screenshot; the application should still treat policy identifiers as sensitive.

### Fund allocation snapshot

NAV date displayed: **2026-12-29**.

| Fund | Allocation | Units | NAV (INR) | Value (INR) |
|---|---:|---:|---:|---:|
| Discovery Fund | 56.31651% | 28,049.22849 | 44.1629 | 1,238,735.27 |
| Diversified Equity Fund | 43.68349% | 22,795.66068 | 42.1510 | 960,859.89 |
| Balanced Fund | 0% | Not displayed | 42.4131 | Not allocated |
| Blue Chip Fund | 0% | Not displayed | 51.2115 | Not allocated |

The two active fund values sum to INR 2,199,595.16, consistent with the displayed total fund value of INR 2,199,595 after rounding.

### Indicative performance from displayed totals

- Invested amount: INR 1,500,000
- Current fund value: INR 2,199,595
- Absolute unrealised gain: **INR 699,595**
- Absolute return: **46.64%**

This is a simple cumulative comparison, not an annualised return. XIRR requires actual premium payment dates and amounts. The screenshot says all five premiums are paid, but does not provide their actual payment dates.

### Valuation and return treatment

- Include the latest evidenced **fund value** as the current investment asset value, with NAV/statement as-of date.
- Sum assured is insurance cover and is **not** an additional asset value.
- Premium amount is a scheduled contractual amount; use the displayed total invested amount and reconcile it against premium receipts before treating it as a complete cash-flow ledger.
- Keep fund value, surrender value and projected/contractual maturity benefits as separate value types.
- Do not calculate XIRR, surrender value or maturity proceeds until the relevant payment history and policy statement are supplied.

## Application requirements

1. Preserve source screenshots/statements as private evidence with authenticated, expiring access; do not expose them through public URLs.
2. Each FD is a separate deposit contract with lifecycle events for additional deposits, partial withdrawals, premature closure, maturity and renewal. Renewal links the old and new deposit to prevent double counting.
3. Store original principal separately from bank-reported current balance, accrued interest, maturity amount and premature-closure proceeds.
4. Keep observation date, source, confidence/review state and currency for every value.
5. Do not count both a current balance that already includes accrual and the accrued-interest field.
6. The ULIP is a policy record plus dated fund-value observations and fund allocation/units/NAV snapshots. Insurance cover remains separate from household investment value.
7. Encrypt sensitive personal and bank/policy identifiers at rest using the existing Asset Desk encryption/key-management pattern.
8. Until missing facts are supplied, display them as unknown/pending rather than zero or an estimate.

## Pending evidence

### ICICI Flexi FDs
- Original principal / deposit amount for each FD
- Interest compounding and payout terms
- Bank statement valuation date and whether current balance includes accrued interest
- TDS and tax certificate details, if available
- Premature-closure value / penalty terms
- Auto-renewal and top-up settings
- Ownership/account attribution

### HDFC SL CREST
- Actual premium payment dates / receipts for XIRR reconciliation
- Latest complete policy statement and fund-wise units/NAV confirmation
- Fund switches and withdrawals, if any
- Current surrender value
- Policy charges and detailed maturity-benefit terms
