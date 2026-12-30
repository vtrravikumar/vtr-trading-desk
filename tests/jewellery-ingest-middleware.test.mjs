import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/_middleware.js";

function context(path, method = "POST", headers = {}) {
  const request = new Request("https://trading.vtrrk.in" + path, { method, headers });
  let nextCalled = false;
  return {
    value: {
      request,
      env: {},
      next: async () => {
        nextCalled = true;
        return new Response("next");
      }
    },
    wasNextCalled: () => nextCalled
  };
}

test("Goodreturns ingestion POST bypasses interactive Access for bearer-secret authentication in handler", async () => {
  const ctx = context("/api/assets/jewellery/rates/ingest", "POST");
  const response = await onRequest(ctx.value);
  assert.equal(response.status, 200);
  assert.equal(ctx.wasNextCalled(), true);
});

test("Goodreturns ingestion bypass is limited to the exact POST route", async () => {
  for (const [path, method] of [
    ["/api/assets/jewellery/rates/ingest", "GET"],
    ["/api/assets/jewellery/rates/ingest/extra", "POST"],
    ["/api/assets/jewellery/valuation", "POST"]
  ]) {
    const ctx = context(path, method);
    const response = await onRequest(ctx.value);
    assert.equal(response.status, 401, path + " " + method + " must still require Access");
    assert.equal(ctx.wasNextCalled(), false);
  }
});
