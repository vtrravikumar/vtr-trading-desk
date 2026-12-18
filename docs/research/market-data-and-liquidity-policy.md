# Market Data, Liquidity and Instrument Eligibility Policy

**Status:** Owner-approved operational methodology; source permissions must be verified before automated production ingestion.  
**Approved:** 2026-12-18  
**Scope:** NSE cash-equity shares and ETFs for research/backtesting/paper trading.

## 1. Source hierarchy and licensing

### Daily traded value and prices
- Preferred source: official NSE CM-UDiFF Common Bhavcopy Final for each trading session, obtained from NSE's All Reports / Daily Reports area.
- Use the exchange's security-wise traded-value field as the daily traded value. Do not reconstruct traded value from close × volume when an official traded-value field is present.
- The same validated daily file may provide EOD price inputs only after schema, series, corporate-action and timestamp checks. The separate valuation policy still requires the official NSE close.
- Keep the original source file, file date, retrieval timestamp, checksum, schema/parser version and ingestion result for audit.
- If a permitted licensed market-data vendor is selected, it must provide equivalent point-in-time daily traded value, official close, instrument identifiers and correction/corporate-action history. Vendor data must be reconciled against exchange records.
- NSE's public reports are an official source candidate, not blanket permission for automated bulk collection, persistent storage, commercial use or redistribution. Before automated ingestion, confirm the applicable NSE/NSE Data terms and permitted use in writing or use a licensed vendor contract covering VTR's intended internal research and paper-trading use. Do not redistribute raw exchange data or expose it publicly.
- No scraping of broker consumer pages, undocumented endpoints or bypass of access controls.

### ETF AUM
- Preferred source: the ETF scheme's latest official AMC factsheet or official portfolio disclosure; AMFI scheme-level disclosure may be used as a corroborating source where it identifies the exact ETF scheme.
- Use scheme-level AUM/net assets, not AMC-wide AUM or category-wide totals. Record scheme name, ISIN, AUM, currency, as-of date, publication date, source URL and retrieval timestamp.
- Monthly factsheets are the normal reference. AUM is considered fresh only when its as-of date is no more than 45 calendar days before the eligibility evaluation date. Older, missing or ambiguous AUM is stale/unknown and the ETF is ineligible for new entries until refreshed.
- If official sources conflict, flag the ETF as unresolved; do not choose the larger value or silently substitute another share class/plan.

### Instrument master and restrictions
Use official NSE daily reports/circulars and the NSE listed-security master as primary reference points. The daily refresh must reconcile:
- NSE symbol, series, ISIN and listing/SME classification.
- Trading/suspension status and effective dates.
- Current surveillance indicators and applicable ASM/GSM/ESM or other special surveillance measures.
- Trade-to-trade / restricted trading series and periodic call-auction or other special trading mode where relevant.
- Price-band changes and applicable exchange/broker restrictions.

The surveillance indicator files and security master are inputs, not a substitute for reading effective circulars when an instrument's status is ambiguous. Maintain an effective-dated restriction record and its source.

## 2. Twenty-session liquidity calculation

Calculate separately for each instrument and each evaluation date:
- **Stock threshold:** 20-session average daily traded value ≥ ₹2 crore.
- **ETF threshold:** 20-session average daily traded value ≥ ₹50 lakh AND fresh scheme AUM ≥ ₹100 crore.

Method:
1. Use the most recent 20 completed NSE cash-market trading sessions, based on the official NSE trading calendar, ending on the latest session for which the final daily file has passed validation.
2. A market holiday has no session row and is not counted. A listed instrument with a valid session row and zero traded value remains a zero in the average; do not drop zero-activity sessions.
3. Require 20 valid session observations for the instrument. If a security was newly listed, suspended, missing from files or has incomplete history for any required session, mark the 20-session measure incomplete and ineligible for new entries. Do not shorten the window or fill missing values with zero/forward-filled values.
4. Compute arithmetic mean of the official daily traded-value field across those 20 sessions, in INR. Preserve full precision for calculations; round only for display.
5. Evaluate after the final daily bhavcopy has been received and validated. Do not use a partial current-session value in the 20-session eligibility calculation.
6. Recalculate after every completed session. Store the full 20-row input set or immutable references/checksums so the result is reproducible.
7. Apply the threshold strictly: equality qualifies; below threshold does not. Record the threshold, computed average, window start/end and all input dates.

This is a research-universe screen, not a guarantee that an intended order can be filled. Each strategy must still apply its own participation, spread, impact and slippage limits.

## 3. Holidays, missing files and corrections

- Use the official NSE cash-market trading calendar; holidays do not count as zero-volume sessions.
- If the expected final file is delayed, absent, corrupt, duplicated or fails schema/reconciliation checks, do not advance the evaluation date. Keep the prior result labelled stale and block new entries that depend on current eligibility.
- A corrected/revised exchange file creates a new data version. Recompute affected windows and preserve the superseded result and correction lineage; never silently overwrite history.
- Duplicate instrument/session rows, conflicting identifiers, impossible negative traded value or invalid currency/units fail validation and quarantine the affected data.
- Do not infer zero traded value from a missing row. Distinguish confirmed zero from absent/unknown data.

## 4. Restrictions and refresh cadence

- Refresh NSE security master, surveillance indicators and relevant restriction/trading-mode reports after each trading session and before the next session's research eligibility is published.
- Recheck material exchange circulars/updates before generating a paper entry. If a source is unavailable, its as-of date is stale, or the instrument's status cannot be resolved, block new entries in that instrument.
- Exclude SME-platform securities, suspended securities, trade-to-trade/restricted series and securities subject to active special surveillance measures (including ASM/GSM/ESM) from the initial eligible universe. This is a deliberately conservative research-universe rule, not a statement that every such measure legally prohibits trading.
- A normal price band/circuit limit alone is not automatically an exclusion; apply the actual current exchange restriction/trading status and the strategy's own liquidity/exit controls. If a price-band change or trading mode cannot be interpreted, mark unresolved and exclude pending review.
- Re-entry after restriction removal requires a fresh status check and a complete valid liquidity window. No AI agent may waive an exclusion.

## 5. Eligibility result and fail-closed behaviour

Every instrument/date result must include:
- Eligibility: eligible / ineligible / unresolved.
- Reason code(s), including liquidity below threshold, insufficient sessions, stale/missing data, stale AUM, restriction/suspension, SME classification or source permission issue.
- Average traded value, threshold, session window and constituent data references.
- ETF AUM value/as-of/publication date where applicable.
- Instrument-master and restriction source versions/as-of timestamps.
- Computation timestamp, parser/code version and data-quality checks.

Missing, stale, unlicensed or unresolved inputs never become zero and never produce an eligible result. An unresolved source permission means automated ingestion is disabled until permission is confirmed. Research can proceed with owner-provided/licensed data fixtures, clearly marked with provenance and usage rights.

## 6. Initial provider decision

- NSE UDiFF daily reports are the preferred exchange-origin source format for EOD traded value and daily market records, subject to written confirmation of permitted automated internal use or an appropriate data licence.
- ETF AUM comes from official AMC scheme factsheets/disclosures, with AMFI used for cross-checking where suitable.
- No paid vendor has yet been selected. Provider selection requires documented coverage, point-in-time history, corporate actions, corrections, reliability, API limits, cost and explicit licence rights for automated internal research/backtesting/paper use.
- HDFC SKY Market Data API is not an assumed market-data source; public developer portal status is inconsistent and its Market Data API is marked Coming Soon. Do not depend on it until HDFC confirms production availability and terms.

## 7. References

- [NSE All Reports](https://www.nseindia.com/all-reports)
- [NSE Data Sharing & Usage Policy](https://www.nseindia.in/static/market-data/nse-data-policy)
- [NSE Data list for research and analysis](https://nsearchives.nseindia.com/web/sites/default/files/inline-files/Data%20list%20under%20NSE%20Data%20Sharing%20Policy%20for%20Research%20and%20Analysis_20250728.pdf)
- [AMFI — Fund Factsheets](https://www.amfiindia.com/investor/become-mf-distributor?zoneName=trackYourMF)
- [HDFC SKY Developer Portal](https://developer.hdfcsky.com/)
