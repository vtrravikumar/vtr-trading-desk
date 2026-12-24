-- Preserve the security description printed on the broker statement separately
-- from an exchange trading symbol, which will be resolved from the NSE master later.
ALTER TABLE portfolio_positions ADD COLUMN instrument_name TEXT;
