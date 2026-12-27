const ALGORITHM = "AES-256-GCM";
const NONCE_BYTES = 12;
const KEY_BYTES = 32;
const AAD_VERSION = 1;

function assertContext(context) {
  const required = ["environment", "entityType", "entityId", "fieldName"];
  for (const key of required) {
    if (typeof context?.[key] !== "string" || !context[key].trim()) {
      throw new TypeError(`Invalid encryption context: ${key}`);
    }
  }
  if (!["preview", "production", "test"].includes(context.environment)) {
    throw new TypeError("Invalid encryption environment");
  }
}

function decodeBase64(value) {
  if (typeof value !== "string" || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new TypeError("Encryption key must be valid base64");
  }
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function encodeBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function bytes(value) {
  return value instanceof Uint8Array ? value : new Uint8Array(value);
}

function aadFor(context, version = AAD_VERSION) {
  return new TextEncoder().encode([
    "vtr-assets",
    version,
    context.environment,
    context.entityType,
    context.entityId,
    context.fieldName
  ].join("\u0000"));
}

function wrappingAad(context, keyVersion) {
  return new TextEncoder().encode(
    new TextDecoder().decode(aadFor(context)) + "\u0000dek-wrap\u0000" + keyVersion
  );
}

async function importKek(keyBase64) {
  const raw = decodeBase64(keyBase64);
  if (raw.byteLength !== KEY_BYTES) {
    throw new TypeError("Encryption key must be exactly 256 bits");
  }
  return crypto.subtle.importKey(
    "raw", raw, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
  );
}

function randomNonce() {
  return crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
}

/**
 * Encrypt one sensitive field using a fresh random DEK and a separately held KEK.
 * The caller must obtain keyBase64 from an environment-specific secret binding.
 * Never pass a key from browser input or persist it in D1.
 */
export async function encryptSensitiveField(plaintext, options) {
  if (typeof plaintext !== "string") throw new TypeError("Sensitive field must be a string");
  const { keyBase64, keyVersion, ...context } = options || {};
  assertContext(context);
  if (typeof keyVersion !== "string" || !/^[A-Za-z0-9._-]{1,40}$/.test(keyVersion)) {
    throw new TypeError("Invalid encryption key version");
  }

  const kek = await importKek(keyBase64);
  const dek = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]
  );
  const dekRaw = await crypto.subtle.exportKey("raw", dek);
  const dataNonce = randomNonce();
  const wrapNonce = randomNonce();
  const encoded = new TextEncoder().encode(plaintext);

  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: dataNonce, additionalData: aadFor(context), tagLength: 128 },
    dek,
    encoded
  );
  const wrappedDek = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: wrapNonce,
      additionalData: wrappingAad(context, keyVersion),
      tagLength: 128
    },
    kek,
    dekRaw
  );

  return {
    algorithm: ALGORITHM,
    key_version: keyVersion,
    aad_version: AAD_VERSION,
    nonce: encodeBase64(dataNonce),
    ciphertext: encodeBase64(bytes(ciphertext)),
    wrapped_dek_nonce: encodeBase64(wrapNonce),
    wrapped_dek: encodeBase64(bytes(wrappedDek))
  };
}

/**
 * Decrypt only on the server after request authentication and authorisation.
 * Context is authenticated as AAD; changing environment, entity or field fails.
 */
export async function decryptSensitiveField(envelope, options) {
  const { keyBase64, keyVersion, ...context } = options || {};
  assertContext(context);
  if (!envelope || envelope.algorithm !== ALGORITHM || envelope.aad_version !== AAD_VERSION) {
    throw new TypeError("Unsupported encrypted field envelope");
  }
  if (typeof keyVersion !== "string" || envelope.key_version !== keyVersion) {
    throw new Error("Encryption key version mismatch");
  }

  const kek = await importKek(keyBase64);
  const wrappedDek = decodeBase64(envelope.wrapped_dek);
  const wrapNonce = decodeBase64(envelope.wrapped_dek_nonce);
  const dataNonce = decodeBase64(envelope.nonce);
  const ciphertext = decodeBase64(envelope.ciphertext);
  if (wrapNonce.byteLength !== NONCE_BYTES || dataNonce.byteLength !== NONCE_BYTES) {
    throw new TypeError("Invalid encrypted field nonce");
  }

  const dekRaw = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: wrapNonce,
      additionalData: wrappingAad(context, keyVersion),
      tagLength: 128
    },
    kek,
    wrappedDek
  );
  const dek = await crypto.subtle.importKey(
    "raw", dekRaw, { name: "AES-GCM", length: 256 }, false, ["decrypt"]
  );
  const cleartext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: dataNonce, additionalData: aadFor(context), tagLength: 128 },
    dek,
    ciphertext
  );
  return new TextDecoder("utf-8", { fatal: true }).decode(cleartext);
}
