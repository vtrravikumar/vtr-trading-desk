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
  assert.equal(body.capabilities.historicalCandles, "pending_live_validation");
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
