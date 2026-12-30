# A4 — Initial fixed-deposit and ULIP records

- **Status:** Initial source capture; owner confirmation / statement reconciliation pending
- **Captured:** 2026-12-30
- **Scope:** Record only facts visible in the owner's screenshots. This document is not a Production D1 import and does not authorise inferred principal, compounding, returns or tax treatment.

## Fixed deposits

Source: owner's HDFC fixed-deposit overview screenshot captured 2026-12-30. The screenshot shows three ongoing deposits and a combined current balance of INR 14,123,507.

| Field | FD 1 | FD 2 | FD 3 |
|---|---:|---:|---:|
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

These totals are arithmetic sums of the three displayed rows. The screenshot does not establish whether the displayed current balance already includes accrued interest, nor does it disclose original principal, compounding convention, payout method, deposit account ownership, tax/TDS details or premature-closure value. Do not add accrued interest to current balance unless the bank statement establishes that it is excluded.

FD reference/account identifiers are intentionally not reproduced in this source document; capture them only in encrypted fields in the application.

## HDFC Life — HDFC SL CREST ULIP

Source: owner's HDFC Life policy dashboard screenshot captured 2026-12-30.

| Field | Displayed value |
|---|---:|
| Product | HDFC SL CREST |
| Policy status | In Force / Active |
| Sum assured | INR 3,000,000 |
| Current fund value | INR 2,199,595 |
| Premium amount | INR 300,000 per year |
| Maturity date | 2031-02-11 |

The policy reference visible in the screenshot is not reproduced here; it must be stored encrypted in the application.

### Valuation and return treatment

- Include the latest evidenced **fund value** as the current investment asset value, with its statement/dashboard as-of date.
- Sum assured is insurance cover and is **not** an additional asset value.
- Premium amount is a contractual scheduled amount, not proof that each premium has been paid.
- Do not calculate invested cost, gain/loss, XIRR, surrender value or maturity proceeds until premium payment dates/history and relevant policy statements are supplied.
- Keep fund value, surrender value and projected/contractual maturity benefits as separate value types.

## Application requirements

1. Preserve the original screenshot/statement as private evidence with an authenticated, expiring access link; do not place sensitive identifiers in public logs or source control.
2. Each FD is a separate deposit contract with lifecycle events for additional deposits, partial withdrawals, premature closure, maturity and renewal. Renewal links the old and new deposit to prevent double counting.
3. Store original principal separately from bank-reported current balance, accrued interest, maturity amount and premature-closure proceeds.
4. Keep observation date, source, confidence/review state and currency for every value.
5. Do not count both a current balance that already includes accrual and the accrued-interest field.
6. The ULIP is a policy record plus dated fund-value observations. Insurance cover remains separate from household investment value.
7. Until missing facts are supplied, display them as unknown/pending rather than zero or an estimate.

## Pending evidence

### Fixed deposits
- Original principal / deposit amount for each FD
- Interest compounding and payout terms
- Bank statement valuation date and whether current balance includes accrued interest
- TDS and tax certificate details, if available
- Premature-closure value / penalty terms
- Auto-renewal and top-up settings
- Ownership/account attribution

### HDFC SL CREST
- Policy commencement date and policy term
- Premium payment history with actual dates and amounts
- Latest fund-wise units and NAV / statement valuation date
- Fund switches and withdrawals, if any
- Current surrender value
- Policy charges and premium payment term
