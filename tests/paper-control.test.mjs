import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "../functions/api/paper/control.js";

function makeRequest(body, origin = "https://desk.example") {
  return new Request("https://desk.example/api/paper/control", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(origin ? { Origin: origin } : {}) },
    body: JSON.stringify(body)
  });
}

function fakeDb(initial = { kill_switch_active: 0, pause_new_entries: 0, version: 1 }) {
  const state = { ...initial };
  const events = new Map();
  return {
    state,
    events,
    prepare(sql) {
      return {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          if (sql.includes("SELECT payload_json")) {
            const event = events.get(this.values[0]);
            return event ? { payload_json: event } : null;
          }
          if (sql.includes("SELECT kill_switch_active")) return { ...state };
          return null;
        }
      };
    },
    async batch(statements) {
      const update = statements[0];
      const [kill, pause, reason, actor, changedAt, expectedVersion] = update.values;
      if (state.version !== expectedVersion) return [{ meta: { changes: 0 } }, { meta: { changes: 0 } }];
      state.kill_switch_active = kill;
      state.pause_new_entries = pause;
      state.reason = reason;
      state.actor = actor;
      state.changed_at = changedAt;
      state.version += 1;
      const event = statements[1];
      const [eventId, key, payload] = event.values;
      events.set(key, payload);
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
    }
  };
}

const payload = (action, version = 1, key = "control-request-00000001") => ({
  action, reason: "operator safety test", expectedVersion: version, idempotencyKey: key
});

test("paper control rejects cross-origin requests", async () => {
  const response = await onRequestPost({
    request: makeRequest(payload("pause_entries"), "https://attacker.example"),
    env: { APP_ENV: "preview", TRADING_DB: fakeDb() }
  });
  assert.equal(response.status, 403);
});

test("paper control activates kill switch and pauses new entries atomically", async () => {
  const db = fakeDb();
  const response = await onRequestPost({
    request: makeRequest(payload("activate_kill_switch")),
    env: { APP_ENV: "preview", TRADING_DB: db },
    data: { identity: { email: "owner@example.test" } }
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.control.killSwitchActive, true);
  assert.equal(body.control.pauseNewEntries, true);
  assert.equal(body.control.version, 2);
  assert.equal(db.events.size, 1);
});

test("kill switch must be explicitly cleared before entries can resume", async () => {
  const db = fakeDb({ kill_switch_active: 1, pause_new_entries: 1, version: 2 });
  const response = await onRequestPost({
    request: makeRequest(payload("resume_entries", 2)),
    env: { APP_ENV: "preview", TRADING_DB: db }
  });
  assert.equal(response.status, 409);
  assert.equal(db.state.version, 2);
});

test("clearing kill switch leaves entries paused until a separate resume action", async () => {
  const db = fakeDb({ kill_switch_active: 1, pause_new_entries: 1, version: 2 });
  const cleared = await onRequestPost({
    request: makeRequest(payload("clear_kill_switch", 2, "control-request-00000002")),
    env: { APP_ENV: "preview", TRADING_DB: db }
  });
  assert.equal(cleared.status, 200);
  assert.equal(db.state.kill_switch_active, 0);
  assert.equal(db.state.pause_new_entries, 1);
  const resumed = await onRequestPost({
    request: makeRequest(payload("resume_entries", 3, "control-request-00000003")),
    env: { APP_ENV: "preview", TRADING_DB: db }
  });
  assert.equal(resumed.status, 200);
  assert.equal(db.state.pause_new_entries, 0);
});

test("paper control uses optimistic versioning and idempotent audit keys", async () => {
  const db = fakeDb();
  const first = await onRequestPost({
    request: makeRequest(payload("pause_entries")),
    env: { APP_ENV: "preview", TRADING_DB: db }
  });
  assert.equal(first.status, 200);
  const replay = await onRequestPost({
    request: makeRequest(payload("pause_entries")),
    env: { APP_ENV: "preview", TRADING_DB: db }
  });
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).status, "replayed");
  assert.equal(db.state.version, 2);
  const conflict = await onRequestPost({
    request: makeRequest(payload("resume_entries", 1, "control-request-00000002")),
    env: { APP_ENV: "preview", TRADING_DB: db }
  });
  assert.equal(conflict.status, 409);
  assert.equal(db.state.version, 2);
});

test("paper control rejects production, missing and unknown APP_ENV before database access", async () => { for (const env of [{ APP_ENV: "production" }, {}, { APP_ENV: "staging" }]) { const response = await onRequestPost({ request: makeRequest(payload("pause_entries")), env }); assert.equal(response.status, 403); assert.equal((await response.json()).error, "preview_only"); } });
