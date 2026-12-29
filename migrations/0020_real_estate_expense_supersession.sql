-- Ensure a source expense can be superseded only once, including concurrent correction requests.
CREATE UNIQUE INDEX IF NOT EXISTS idx_real_estate_expense_single_supersession
  ON real_estate_expense_events(expense_id)
  WHERE event_type = 'superseded';

INSERT INTO d1_migrations(name) VALUES ('0020_real_estate_expense_supersession.sql');
