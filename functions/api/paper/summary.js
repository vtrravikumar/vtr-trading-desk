const CAPITAL_PER_FAMILY = 125000;
const FAMILIES = ["swing", "positional"];

function unavailable() {
  return Response.json({
    status: "not_configured",
    message: "Paper-trading D1 schema is not available. Apply migration 0002 to the Preview database."
  }, { status: 503 });
}

export async function onRequestGet({ env }) {
  if (!env.TRADING_DB) return unavailable();
  try {
    const db = env.TRADING_DB;
    const [accounts, positions, control] = await Promise.all([
      db.prepare(
        "SELECT family, initial_capital, cash_balance, status, version, updated_at FROM paper_accounts ORDER BY family"
      ).all(),
      db.prepare(
        "SELECT family, COUNT(*) AS open_positions FROM paper_positions GROUP BY family"
      ).all(),
      db.prepare(
        "SELECT kill_switch_active, pause_new_entries, reason, actor, changed_at, version FROM paper_control WHERE control_id = 1"
      ).first()
    ]);
    const rows = accounts.results || [];
    return Response.json({
      status: rows.length === 2 ? "ready" : rows.length === 0 ? "uninitialised" : "incomplete",
      simulationOnly: true,
      liveTradingEnabled: false,
      accounts: FAMILIES.map((family) => {
        const account = rows.find((row) => row.family === family);
        const position = (positions.results || []).find((row) => row.family === family);
        return account ? {
          family: account.family,
          initialCapital: account.initial_capital,
          cashBalance: account.cash_balance,
          status: account.status,
          version: account.version,
          openPositions: position?.open_positions || 0,
          updatedAt: account.updated_at
        } : null;
      }),
      control: control ? {
        killSwitchActive: Boolean(control.kill_switch_active),
        pauseNewEntries: Boolean(control.pause_new_entries),
        version: control.version,
        reason: control.reason,
        changedAt: control.changed_at
      } : {
        killSwitchActive: false,
        pauseNewEntries: false,
        reason: null,
        changedAt: null
      }
    });
  } catch {
    return unavailable();
  }
}

export async function onRequestPost({ request, env, data }) {
  if (env.APP_ENV !== "preview") return Response.json({ error: "preview_only" }, { status: 403 });
  if (!env.TRADING_DB) return unavailable();
  const origin = request.headers.get("Origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return Response.json({ error: "same_origin_required" }, { status: 403 });
  }
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return Response.json({ error: "application_json_required" }, { status: 415 });
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  if (body?.action !== "initialise_preview_accounts" || Object.keys(body).some((key) => key !== "action")) {
    return Response.json({ error: "unsupported_action" }, { status: 400 });
  }
  const db = env.TRADING_DB;
  try {
    const existing = await db.prepare("SELECT family FROM paper_accounts").all();
    const rows = existing.results || [];
    if (rows.length === 2 && FAMILIES.every((family) => rows.some((row) => row.family === family))) {
      const [ledger, events, control] = await Promise.all([
        db.prepare("SELECT COUNT(*) AS count FROM paper_cash_ledger WHERE event_type = 'initial_funding'").first(),
        db.prepare("SELECT COUNT(*) AS count FROM paper_events WHERE event_type = 'account_initialised'").first(),
        db.prepare("SELECT control_id FROM paper_control WHERE control_id = 1").first()
      ]);
      if (ledger?.count === 2 && events?.count === 2 && control?.control_id === 1) {
        return Response.json({ status: "already_initialised", simulationOnly: true });
      }
      return Response.json({
        status: "inconsistent_state",
        message: "Account initialisation records are incomplete. No changes were made; operator reconciliation is required."
      }, { status: 409 });
    }
    if (rows.length !== 0) {
      return Response.json({
        status: "inconsistent_state",
        message: "Account records are partial. No changes were made; operator reconciliation is required."
      }, { status: 409 });
    }
    if (typeof db.batch !== "function") {
      return Response.json({ error: "atomic_batch_unavailable" }, { status: 503 });
    }
    const actor = String(data?.identity?.email || "cloudflare-access-owner");
    const now = new Date().toISOString();
    const statements = [];
    for (const family of FAMILIES) {
      statements.push(db.prepare(
        "INSERT INTO paper_accounts (family, initial_capital, cash_balance, status, version, created_at, updated_at) VALUES (?, ?, ?, 'active', 1, ?, ?)"
      ).bind(family, CAPITAL_PER_FAMILY, CAPITAL_PER_FAMILY, now, now));
      statements.push(db.prepare(
        "INSERT INTO paper_cash_ledger (ledger_id, idempotency_key, family, event_type, amount, cash_after, reason, occurred_at, created_at) VALUES (?, ?, ?, 'initial_funding', ?, ?, 'Approved initial paper capital', ?, ?)"
      ).bind("initial-" + family, "paper-initial-funding-" + family + "-v1", family,
        CAPITAL_PER_FAMILY, CAPITAL_PER_FAMILY, now, now));
      statements.push(db.prepare(
        "INSERT INTO paper_events (event_id, idempotency_key, family, event_type, entity_type, entity_id, payload_json, actor, occurred_at, created_at) VALUES (?, ?, ?, 'account_initialised', 'paper_account', ?, ?, ?, ?, ?)"
      ).bind("event-initial-" + family, "paper-account-initialised-" + family + "-v1", family,
        family, JSON.stringify({ initialCapital: CAPITAL_PER_FAMILY, currency: "INR", simulationOnly: true }),
        actor, now, now));
    }
    statements.push(db.prepare(
      "INSERT INTO paper_control (control_id, kill_switch_active, pause_new_entries, reason, actor, changed_at) VALUES (1, 0, 0, 'Initial paper environment', ?, ?)"
    ).bind(actor, now));
    await db.batch(statements);
    return Response.json({
      status: "initialised",
      simulationOnly: true,
      liveTradingEnabled: false,
      accounts: FAMILIES.map((family) => ({
        family,
        initialCapital: CAPITAL_PER_FAMILY,
        cashBalance: CAPITAL_PER_FAMILY,
        currency: "INR"
      }))
    }, { status: 201 });
  } catch {
    return unavailable();
  }
}
