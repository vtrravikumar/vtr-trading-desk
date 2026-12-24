import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/_middleware.js";
import { onRequestGet } from "../functions/api/portfolio/summary.js";

function context(path, headers = {}, env = {}) {
  return {
    request: new Request(`https://desk.example${path}`, { headers }),
    env,
    data: {},
    next: async () => new Response("next")
  };
}

test("health endpoint is intentionally non-sensitive and does not require Access", async () => {
  const response = await onRequest(context("/api/health"));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "ok",
    service: "vtr-trading-desk-api",
    data: "not-connected"
  });
});

test("API requests without an Access assertion are rejected", async () => {
  const response = await onRequest(context("/api/portfolio/summary"));
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "authentication_required" });
});

test("Cloudflare Access cookie is recognised when assertion header is absent", async () => {
  const response = await onRequest(context(
    "/api/portfolio/summary",
    { Cookie: "CF_Authorization=malformed-token" }
  ));
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "unauthorised" });
});

test("non-API assets pass through without authentication", async () => {
  const response = await onRequest(context("/"));
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "next");
});

test("portfolio endpoint fails closed when D1 is not bound", async () => {
  const response = await onRequestGet({ env: {}, data: { identity: { email: 'owner@example.test' } } });
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.status, "not_configured");
  assert.equal(body.complete, false);
});

test("portfolio endpoint reports empty rather than inventing a snapshot", async () => {
  const response = await onRequestGet({
    env: { TRADING_DB: { prepare: () => ({ first: async () => null }) } },
    data: { identity: { email: 'owner@example.test' } }
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, "empty");
  assert.equal(body.complete, false);
});
