import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/api/assets/encryption-self-test.js";

const key = Buffer.alloc(32, 23).toString("base64");

test("runtime probe performs a synthetic round trip in Preview without D1", async () => {
  const response = await onRequest({
    request: new Request("https://preview.example/api/assets/encryption-self-test"),
    env: { APP_ENV: "preview", ASSET_KEK_V1: key }
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "ok",
    check: "synthetic_round_trip",
    algorithm: "AES-256-GCM",
    key_version: "v1",
    environment: "preview",
    d1_accessed: false
  });
});

test("runtime probe is unavailable outside Preview", async () => {
  const response = await onRequest({
    request: new Request("https://production.example/api/assets/encryption-self-test"),
    env: { APP_ENV: "production", ASSET_KEK_V1: key }
  });
  assert.equal(response.status, 404);
});

test("runtime probe fails closed when Preview key is missing", async () => {
  const response = await onRequest({
    request: new Request("https://preview.example/api/assets/encryption-self-test"),
    env: { APP_ENV: "preview" }
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "asset_encryption_unavailable" });
});

test("runtime probe accepts GET only", async () => {
  const response = await onRequest({
    request: new Request("https://preview.example/api/assets/encryption-self-test", { method: "POST" }),
    env: { APP_ENV: "preview", ASSET_KEK_V1: key }
  });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("Allow"), "GET");
});
