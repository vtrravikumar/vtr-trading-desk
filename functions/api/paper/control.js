const ACTIONS = new Set([
  "pause_entries", "resume_entries", "activate_kill_switch", "clear_kill_switch"
]);

function error(message, status) {
  return Response.json({ error: message }, { status });
}

export async function onRequestPost({ request, env, data }) {
  if (env.APP_ENV !== "preview") return error("preview_only", 403);
  if (!env.TRADING_DB) return error("paper_database_unavailable", 503);
  if (request.headers.get("Origin") !== new URL(request.url).origin) {
    return error("same_origin_required", 403);
  }
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return error("application_json_required", 415);
  }
  let body;
  try { body = await request.json(); } catch { return error("invalid_json", 400); }
  if (!body || Object.keys(body).some((key) =>
    !["action", "reason", "expectedVersion", "idempotencyKey"].includes(key))) {
    return error("invalid_request", 400);
  }
  if (!ACTIONS.has(body.action)) return error("unsupported_action", 400);
  if (typeof body.reason !== "string" || !body.reason.trim() || body.reason.length > 300) {
    return error("reason_required", 400);
  }
  if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 1) {
    return error("expected_version_required", 400);
  }
  if (typeof body.idempotencyKey !== "string" ||
      !/^[A-Za-z0-9._:-]{16,128}$/.test(body.idempotencyKey)) {
    return error("valid_idempotency_key_required", 400);
  }

  const db = env.TRADING_DB;
  try {
    const prior = await db.prepare(
      "SELECT payload_json FROM paper_events WHERE idempotency_key = ?"
    ).bind(body.idempotencyKey).first();
    if (prior) {
      return Response.json({ status: "replayed", control: JSON.parse(prior.payload_json) });
    }
    const current = await db.prepare(
      "SELECT kill_switch_active, pause_new_entries, version FROM paper_control WHERE control_id = 1"
    ).first();
    if (!current) return error("paper_accounts_not_initialised", 409);
    if (current.version !== body.expectedVersion) {
      return Response.json({ error: "control_version_conflict", currentVersion: current.version }, { status: 409 });
    }
    if (body.action === "resume_entries" && current.kill_switch_active) {
      return error("kill_switch_must_be_cleared_first", 409);
    }

    let kill = current.kill_switch_active;
    let pause = current.pause_new_entries;
    if (body.action === "pause_entries") pause = 1;
    if (body.action === "resume_entries") pause = 0;
    if (body.action === "activate_kill_switch") { kill = 1; pause = 1; }
    if (body.action === "clear_kill_switch") { kill = 0; pause = 1; }

    const actor = String(data?.identity?.email || "cloudflare-access-owner");
    const now = new Date().toISOString();
    const nextVersion = current.version + 1;
    const payload = {
      action: body.action,
      killSwitchActive: Boolean(kill),
      pauseNewEntries: Boolean(pause),
      reason: body.reason.trim(),
      actor,
      version: nextVersion,
      changedAt: now
    };
    const statements = [
      db.prepare(
        "UPDATE paper_control SET kill_switch_active = ?, pause_new_entries = ?, reason = ?, actor = ?, changed_at = ?, version = version + 1 WHERE control_id = 1 AND version = ?"
      ).bind(kill, pause, payload.reason, actor, now, body.expectedVersion),
      db.prepare(
        "INSERT INTO paper_events (event_id, idempotency_key, family, event_type, entity_type, entity_id, payload_json, actor, occurred_at, created_at) SELECT ?, ?, NULL, 'risk_control_changed', 'paper_control', '1', ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM paper_control WHERE control_id = 1 AND version = ?)"
      ).bind("control-" + body.idempotencyKey, body.idempotencyKey, JSON.stringify(payload),
        actor, now, now, nextVersion)
    ];
    const results = await db.batch(statements);
    if (!results?.[0]?.meta || results[0].meta.changes !== 1) {
      return Response.json({ error: "control_version_conflict" }, { status: 409 });
    }
    return Response.json({ status: "updated", control: payload });
  } catch {
    return error("paper_control_unavailable", 503);
  }
}
