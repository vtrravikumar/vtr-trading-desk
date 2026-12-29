-- Review decisions for append-only real-estate expense history.
ALTER TABLE real_estate_expense_events
  ADD COLUMN review_status TEXT
  CHECK (review_status IS NULL OR review_status IN ('needs_review','accepted','rejected'));

INSERT INTO d1_migrations(name) VALUES ('0019_real_estate_review_events.sql');
