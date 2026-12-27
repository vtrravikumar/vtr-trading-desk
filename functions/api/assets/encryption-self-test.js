import {
  encryptSensitiveField,
  decryptSensitiveField
} from "../../lib/field-encryption.js";
import { buildAssetEncryptionOptions } from "../../lib/asset-key-provider.js";

const SYNTHETIC_VALUE = "VTR-ASSET-ENCRYPTION-RUNTIME-SELF-TEST";
const SYNTHETIC_CONTEXT = Object.freeze({
  entityType: "encryption_self_test",
  entityId: "synthetic_preview_probe_v1",
  fieldName: "synthetic_value"
});

export async function onRequest({ request, env }) {
  if (request.method !== "GET") {
    return Response.json({ error: "method_not_allowed" }, { status: 405, headers: { Allow: "GET" } });
  }

  // This diagnostic is deliberately Preview-only. It never reads or writes D1.
  if (String(env?.APP_ENV || "").trim().toLowerCase() !== "preview") {
    return Response.json({ error: "preview_only" }, { status: 404 });
  }

  try {
    const options = buildAssetEncryptionOptions(env, SYNTHETIC_CONTEXT);
    const envelope = await encryptSensitiveField(SYNTHETIC_VALUE, options);
    const recovered = await decryptSensitiveField(envelope, options);
    if (recovered !== SYNTHETIC_VALUE) {
      return Response.json({ status: "failed", check: "round_trip" }, { status: 503 });
    }

    return Response.json({
      status: "ok",
      check: "synthetic_round_trip",
      algorithm: envelope.algorithm,
      key_version: envelope.key_version,
      environment: options.environment,
      d1_accessed: false
    });
  } catch {
    // Do not return key material, exception details, ciphertext or plaintext.
    return Response.json({ error: "asset_encryption_unavailable" }, { status: 503 });
  }
}
