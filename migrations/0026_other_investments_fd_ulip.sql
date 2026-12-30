PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS other_investment_assets (
 investment_id TEXT PRIMARY KEY,
 investment_type TEXT NOT NULL CHECK(investment_type IN ('fixed_deposit','ulip','mutual_fund','bond','other')),
 provider_name TEXT NOT NULL, product_name TEXT NOT NULL, display_label TEXT NOT NULL,
 lifecycle_status TEXT NOT NULL DEFAULT 'active' CHECK(lifecycle_status IN ('active','matured','closed','surrendered')),
 start_date TEXT, maturity_date TEXT, currency TEXT NOT NULL DEFAULT 'INR',
 annual_interest_rate REAL, current_balance REAL, accrued_interest REAL, maturity_amount REAL,
 invested_amount REAL, current_fund_value REAL, sum_assured REAL, premium_amount REAL,
 premium_frequency TEXT, premiums_paid INTEGER, premium_payment_term_years INTEGER, policy_term_years INTEGER,
 valuation_as_of TEXT, source_code TEXT NOT NULL DEFAULT 'owner_screenshot_2026_12_30',
 review_status TEXT NOT NULL DEFAULT 'needs_review' CHECK(review_status IN ('needs_review','accepted','rejected')),
 sensitive_reference_envelope TEXT, notes_envelope TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS other_investment_fund_positions (
 fund_position_id TEXT PRIMARY KEY, investment_id TEXT NOT NULL REFERENCES other_investment_assets(investment_id),
 fund_name TEXT NOT NULL, allocation_percent REAL NOT NULL, units REAL, nav REAL, value_amount REAL, nav_date TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_other_investment_assets_status ON other_investment_assets(lifecycle_status,investment_type);
CREATE INDEX IF NOT EXISTS idx_other_investment_funds_asset ON other_investment_fund_positions(investment_id,nav_date);
INSERT OR IGNORE INTO other_investment_assets
(investment_id,investment_type,provider_name,product_name,display_label,start_date,maturity_date,annual_interest_rate,current_balance,accrued_interest,maturity_amount,valuation_as_of,source_code)
VALUES
('icici-flexi-fd-01','fixed_deposit','ICICI Bank','Flexi Fixed Deposit','ICICI Flexi FD 1','2025-12-10','2027-12-11',6.60,3564473,247696,3989461,'2026-12-30','owner_screenshot_2026_12_30'),
('icici-flexi-fd-02','fixed_deposit','ICICI Bank','Flexi Fixed Deposit','ICICI Flexi FD 2','2026-03-26','2027-06-26',6.25,5969863,284996,6445167,'2026-12-30','owner_screenshot_2026_12_30'),
('icici-flexi-fd-03','fixed_deposit','ICICI Bank','Flexi Fixed Deposit','ICICI Flexi FD 3','2026-03-26','2027-06-26',6.25,4589171,219083,4954543,'2026-12-30','owner_screenshot_2026_12_30'),
('hdfc-sl-crest-ulip','ulip','HDFC Life','HDFC SL CREST','HDFC SL CREST ULIP','2021-02-11','2031-02-11',NULL,NULL,NULL,NULL,NULL,'owner_screenshot_2026_12_30');
UPDATE other_investment_assets SET invested_amount=1500000,current_fund_value=2199595,sum_assured=3000000,premium_amount=300000,premium_frequency='annual',premiums_paid=5,premium_payment_term_years=5,policy_term_years=10,valuation_as_of='2026-12-29' WHERE investment_id='hdfc-sl-crest-ulip';
INSERT OR IGNORE INTO other_investment_fund_positions(fund_position_id,investment_id,fund_name,allocation_percent,units,nav,value_amount,nav_date)
VALUES
('hdfc-crest-discovery-20261229','hdfc-sl-crest-ulip','Discovery Fund',56.31651,28049.22849,44.1629,1238735.27,'2026-12-29'),
('hdfc-crest-diversified-equity-20261229','hdfc-sl-crest-ulip','Diversified Equity Fund',43.68349,22795.66068,42.1510,960859.89,'2026-12-29'),
('hdfc-crest-balanced-20261229','hdfc-sl-crest-ulip','Balanced Fund',0,NULL,42.4131,0,'2026-12-29'),
('hdfc-crest-bluechip-20261229','hdfc-sl-crest-ulip','Blue Chip Fund',0,NULL,51.2115,0,'2026-12-29');
INSERT INTO d1_migrations(name) VALUES ('0026_other_investments_fd_ulip.sql');
