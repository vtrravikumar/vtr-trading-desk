PRAGMA foreign_keys = ON;

-- Durable paper-trading state. This schema is simulation-only and has no
-- broker-order or live-execution credentials/fields.

CREATE TABLE IF NOT EXISTS paper_accounts (
  family TEXT PRIMARY KEY CHECK (family IN ('swing', 'positional')),
  initial_capital REAL NOT NULL CHECK (initial_capital > 0),
  cash_balance REAL NOT NULL CHECK (cash_balance >= 0),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'paused', 'halted', 'closed')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS paper_cash_ledger (
  ledger_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  family TEXT NOT NULL REFERENCES paper_accounts(family),
  event_type TEXT NOT NULL
    CHECK (event_type IN ('initial_funding', 'buy_debit', 'sell_credit', 'fee_debit',
                          'dividend_credit', 'adjustment', 'reversal')),
  amount REAL NOT NULL,
  cash_after REAL NOT NULL CHECK (cash_after >= 0),
  reference_type TEXT,
  reference_id TEXT,
  reason TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_paper_cash_ledger_family_time
  ON paper_cash_ledger(family, occurred_at, ledger_id);

CREATE TABLE IF NOT EXISTS paper_orders (
  order_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  family TEXT NOT NULL REFERENCES paper_accounts(family),
  instrument_id TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('buy', 'sell')),
  order_type TEXT NOT NULL CHECK (order_type IN ('market', 'limit', 'stop')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  limit_price REAL CHECK (limit_price IS NULL OR limit_price > 0),
  stop_price REAL CHECK (stop_price IS NULL OR stop_price > 0),
  status TEXT NOT NULL CHECK (status IN
    ('pending', 'accepted', 'partially_filled', 'filled', 'rejected', 'cancelled', 'expired')),
  strategy_version TEXT,
  submitted_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  rejection_code TEXT,
  CHECK ((order_type = 'market' AND limit_price IS NULL) OR
         (order_type = 'limit' AND limit_price IS NOT NULL) OR
         (order_type = 'stop' AND stop_price IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_paper_orders_family_status
  ON paper_orders(family, status, submitted_at);
CREATE INDEX IF NOT EXISTS idx_paper_orders_instrument
  ON paper_orders(instrument_id, submitted_at);

CREATE TABLE IF NOT EXISTS paper_fills (
  fill_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  order_id TEXT NOT NULL REFERENCES paper_orders(order_id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  fill_price REAL NOT NULL CHECK (fill_price > 0),
  fees REAL NOT NULL DEFAULT 0 CHECK (fees >= 0),
  execution_cost REAL NOT NULL DEFAULT 0 CHECK (execution_cost >= 0),
  liquidity_source TEXT NOT NULL,
  filled_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_paper_fills_order
  ON paper_fills(order_id, filled_at);

CREATE TABLE IF NOT EXISTS paper_positions (
  family TEXT NOT NULL REFERENCES paper_accounts(family),
  instrument_id TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  average_entry_price REAL NOT NULL CHECK (average_entry_price > 0),
  stop_price REAL NOT NULL CHECK (stop_price > 0),
  strategy_version TEXT,
  opened_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (family, instrument_id)
);

CREATE TABLE IF NOT EXISTS paper_risk_state (
  family TEXT PRIMARY KEY REFERENCES paper_accounts(family),
  policy_version TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  session_date TEXT NOT NULL,
  state_version INTEGER NOT NULL CHECK (state_version > 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS paper_events (
  event_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  family TEXT REFERENCES paper_accounts(family),
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  actor TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_paper_events_family_time
  ON paper_events(family, occurred_at, event_id);

CREATE TABLE IF NOT EXISTS paper_control (
  control_id INTEGER PRIMARY KEY CHECK (control_id = 1),
  kill_switch_active INTEGER NOT NULL DEFAULT 0 CHECK (kill_switch_active IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  pause_new_entries INTEGER NOT NULL DEFAULT 0 CHECK (pause_new_entries IN (0, 1)),
  reason TEXT,
  actor TEXT,
  changed_at TEXT NOT NULL
);

-- Financial ledger and execution evidence are append-only. Corrections must
-- be represented by compensating entries/events, never destructive updates.
CREATE TRIGGER IF NOT EXISTS paper_cash_ledger_no_update
BEFORE UPDATE ON paper_cash_ledger
BEGIN SELECT RAISE(ABORT, 'paper cash ledger is append-only'); END;
CREATE TRIGGER IF NOT EXISTS paper_cash_ledger_no_delete
BEFORE DELETE ON paper_cash_ledger
BEGIN SELECT RAISE(ABORT, 'paper cash ledger is append-only'); END;
CREATE TRIGGER IF NOT EXISTS paper_fills_no_update
BEFORE UPDATE ON paper_fills
BEGIN SELECT RAISE(ABORT, 'paper fills are append-only'); END;
CREATE TRIGGER IF NOT EXISTS paper_fills_no_delete
BEFORE DELETE ON paper_fills
BEGIN SELECT RAISE(ABORT, 'paper fills are append-only'); END;
CREATE TRIGGER IF NOT EXISTS paper_events_no_update
BEFORE UPDATE ON paper_events
BEGIN SELECT RAISE(ABORT, 'paper events are append-only'); END;
CREATE TRIGGER IF NOT EXISTS paper_events_no_delete
BEFORE DELETE ON paper_events
BEGIN SELECT RAISE(ABORT, 'paper events are append-only'); END;
