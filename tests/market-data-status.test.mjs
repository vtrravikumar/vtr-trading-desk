import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "../functions/api/market-data/status.js";

test("market-data status requires authenticated Access identity", async () => {
  const response = await onRequestGet({ env: {} });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "authentication_required" });
});

test("market-data status reports missing token without attempting provider connection", async () => {
  const response = await onRequestGet({
    env: {}, data: { identity: { email: "owner@example.test" } }
  });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.provider, "upstox");
  assert.equal(body.credentialType, "analytics_access_token");
  assert.equal(body.credentialConfigured, false);
  assert.equal(body.connected, false);
  assert.equal(body.capabilities.historicalCandles, "not_enabled");
  assert.equal(body.capabilities.quotes, "disabled");
  assert.equal(body.environment, "unknown");
  assert.equal(body.capabilities.orderExecution, "not_supported");
});

test("market-data status reports configured token without returning token material or claiming connectivity", async () => {
  const secret = "never-return-this-secret";
  const response = await onRequestGet({
    env: { UPSTOX_ANALYTICS_TOKEN: secret },
    data: { identity: { email: "owner@example.test" } }
  });
  const raw = await response.text();
  const body = JSON.parse(raw);
  assert.equal(response.status, 200);
  assert.equal(body.credentialConfigured, true);
  assert.equal(body.connected, false);
  assert.equal(raw.includes(secret), false);
});

test("market-data status treats an empty or whitespace token as unconfigured", async () => {
  for (const token of ["", "   "]) {
    const response = await onRequestGet({
      env: { UPSTOX_ANALYTICS_TOKEN: token },
      data: { identity: { email: "owner@example.test" } }
    });
    const body = await response.json();
    assert.equal(body.credentialConfigured, false);
  }
});

test("market-data status reports the shared live quote switch in either environment", async () => {
  for (const environment of ["preview", "production"]) {
    const disabled = await onRequestGet({
      env: { APP_ENV: environment, ENABLE_UPSTOX_LIVE_QUOTES: "false" },
      data: { identity: { email: "owner@example.test" } }
    });
    assert.equal((await disabled.json()).capabilities.quotes, "disabled");
    const enabled = await onRequestGet({
      env: { APP_ENV: environment, ENABLE_UPSTOX_LIVE_QUOTES: "true" },
      data: { identity: { email: "owner@example.test" } }
    });
    assert.equal((await enabled.json()).capabilities.quotes, "enabled");
  }
});
