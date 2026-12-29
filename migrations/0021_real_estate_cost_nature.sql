-- Distinguish recurring operating bills from one-time and capital property costs.
ALTER TABLE real_estate_expenses ADD COLUMN cost_nature TEXT NOT NULL DEFAULT 'operating'
  CHECK (cost_nature IN ('operating','one_time','capital_improvement'));

INSERT INTO d1_migrations(name) VALUES ('0021_real_estate_cost_nature.sql');
