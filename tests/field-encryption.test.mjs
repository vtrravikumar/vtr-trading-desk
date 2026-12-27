import test from "node:test";
import assert from "node:assert/strict";
import {
  encryptSensitiveField,
  decryptSensitiveField
} from "../functions/lib/field-encryption.js";

const keyBytes = Uint8Array.from({ length: 32 }, (_, index) => index + 1);
const keyBase64 = Buffer.from(keyBytes).toString("base64");
const context = {
  environment: "test",
  entityType: "financial_account",
  entityId: "asset_test_001",
  fieldName: "account_identifier",
  keyVersion: "test-v1",
  keyBase64
};

test("sensitive field round-trips without storing plaintext in the envelope", async () => {
  const plaintext = "TEST-ACCOUNT-IDENTIFIER-123456";
  const envelope = await encryptSensitiveField(plaintext, context);
  assert.equal(JSON.stringify(envelope).includes(plaintext), false);
  assert.equal(envelope.algorithm, "AES-256-GCM");
  assert.equal(await decryptSensitiveField(envelope, context), plaintext);
});

test("fresh encryption uses independent nonces and ciphertext", async () => {
  const first = await encryptSensitiveField("same value", context);
  const second = await encryptSensitiveField("same value", context);
  assert.notEqual(first.nonce, second.nonce);
  assert.notEqual(first.wrapped_dek_nonce, second.wrapped_dek_nonce);
  assert.notEqual(first.ciphertext, second.ciphertext);
});

test("ciphertext cannot be moved to a different field or entity", async () => {
  const envelope = await encryptSensitiveField("private", context);
  await assert.rejects(
    decryptSensitiveField(envelope, { ...context, fieldName: "display_name" })
  );
  await assert.rejects(
    decryptSensitiveField(envelope, { ...context, entityId: "asset_test_002" })
  );
});

test("ciphertext cannot be decrypted with another environment or key", async () => {
  const envelope = await encryptSensitiveField("private", context);
  await assert.rejects(
    decryptSensitiveField(envelope, { ...context, environment: "preview" })
  );
  const otherKey = Buffer.alloc(32, 99).toString("base64");
  await assert.rejects(
    decryptSensitiveField(envelope, { ...context, keyBase64: otherKey })
  );
});

test("tampering with ciphertext or wrapped DEK fails authentication", async () => {
  const envelope = await encryptSensitiveField("private", context);
  const tamperedCiphertext = { ...envelope, ciphertext: Buffer.from("tampered").toString("base64") };
  const tamperedDek = { ...envelope, wrapped_dek: Buffer.from("tampered").toString("base64") };
  await assert.rejects(decryptSensitiveField(tamperedCiphertext, context));
  await assert.rejects(decryptSensitiveField(tamperedDek, context));
});

test("invalid key sizes and unsupported envelopes fail closed", async () => {
  await assert.rejects(
    encryptSensitiveField("private", { ...context, keyBase64: Buffer.alloc(16).toString("base64") }),
    /exactly 256 bits/
  );
  const envelope = await encryptSensitiveField("private", context);
  await assert.rejects(
    decryptSensitiveField({ ...envelope, aad_version: 99 }, context),
    /Unsupported encrypted field envelope/
  );
});

test("tampering with either nonce fails authentication", async () => {
  const envelope = await encryptSensitiveField("private", context);
  const flipFirstByte = (value) => {
    const bytes = Buffer.from(value, "base64");
    bytes[0] ^= 0x01;
    return bytes.toString("base64");
  };
  await assert.rejects(
    decryptSensitiveField({ ...envelope, nonce: flipFirstByte(envelope.nonce) }, context)
  );
  await assert.rejects(
    decryptSensitiveField(
      { ...envelope, wrapped_dek_nonce: flipFirstByte(envelope.wrapped_dek_nonce) },
      context
    )
  );
});

test("wrong key version and entity type fail closed", async () => {
  const envelope = await encryptSensitiveField("private", context);
  await assert.rejects(
    decryptSensitiveField(envelope, { ...context, keyVersion: "test-v2" }),
    /key version mismatch/
  );
  await assert.rejects(
    decryptSensitiveField(envelope, { ...context, entityType: "property" })
  );
});
