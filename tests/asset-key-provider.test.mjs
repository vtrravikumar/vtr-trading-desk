import test from "node:test";
import assert from "node:assert/strict";
import {
  getAssetEncryptionKey,
  buildAssetEncryptionOptions
} from "../functions/lib/asset-key-provider.js";

const key = Buffer.alloc(32, 7).toString("base64");

test("key provider resolves Preview key from server bindings", () => {
  const result = getAssetEncryptionKey({ APP_ENV: "preview", ASSET_KEK_V1: key });
  assert.deepEqual(result, { environment: "preview", keyBase64: key, keyVersion: "v1" });
});

test("key provider resolves Production only when Production environment is explicit", () => {
  const result = getAssetEncryptionKey({ APP_ENV: "production", ASSET_KEK_V1: key });
  assert.equal(result.environment, "production");
});

test("key provider fails closed when environment or secret is missing", () => {
  assert.throws(() => getAssetEncryptionKey({ ASSET_KEK_V1: key }), /environment_invalid/);
  assert.throws(() => getAssetEncryptionKey({ APP_ENV: "preview" }), /key_unavailable/);
  assert.throws(() => getAssetEncryptionKey({ APP_ENV: "development", ASSET_KEK_V1: key }), /environment_invalid/);
});

test("encryption context contains opaque server-provided identity fields", () => {
  const result = buildAssetEncryptionOptions(
    { APP_ENV: "preview", ASSET_KEK_V1: key },
    { entityType: "financial_account", entityId: "ast_01HXYZ", fieldName: "account_identifier" }
  );
  assert.equal(result.environment, "preview");
  assert.equal(result.entityId, "ast_01HXYZ");
  assert.equal(result.fieldName, "account_identifier");
});

test("invalid encryption context is rejected", () => {
  assert.throws(
    () => buildAssetEncryptionOptions(
      { APP_ENV: "preview", ASSET_KEK_V1: key },
      { entityType: "financial_account", entityId: "", fieldName: "account_identifier" }
    ),
    /context_invalid_entityId/
  );
});
