# Encryption spike — implementation boundary and validation

- **Status:** Synthetic-data prototype; not ready for household data
- **Date:** 2026-12-27
- **Related:** ADR-005

## What exists

`functions/lib/field-encryption.js` provides two server-side primitives:

- `encryptSensitiveField(plaintext, options)`
- `decryptSensitiveField(envelope, options)`

The prototype uses Web Crypto AES-256-GCM. It generates a fresh random 256-bit DEK for each encrypted field, encrypts the field with a 96-bit random nonce and 128-bit authentication tag, then wraps the DEK using an environment-supplied 256-bit KEK with a separate nonce. The envelope contains algorithm, key version, AAD version, ciphertext, data nonce, wrapped DEK and wrapping nonce.

Authenticated additional data binds the envelope to:
- application namespace and AAD version;
- environment (`preview`, `production`, or `test`);
- entity type and opaque entity ID;
- field name;
- key version for the wrapped DEK.

A ciphertext copied to a different field, entity or environment must fail authentication. Decryption requires an exact key-version match and fails closed on unsupported envelope versions.

## Key custody integration — not yet implemented

The helper accepts `keyBase64` as an argument so it can be tested independently. Production application code must never accept this value from a browser request or persist it in D1.

The intended initial Cloudflare deployment model is a Pages Function environment secret (for example, `ASSET_KEK_V1`) with a separately generated random 32-byte value for Preview and Production. The value must be generated and provisioned out-of-band; it must never be committed, echoed, added to CI variables, or pasted into chat. Preview and Production secrets must be different. Local tests use synthetic test-only keys.

Cloudflare Workers secrets are suitable runtime secret bindings, but they are not a complete external KMS/HSM service. This prototype's threat model is protection against D1/database-only disclosure and accidental source/log exposure. It does not protect plaintext from a compromised Worker, malicious deployment administrator, or authorised runtime code. If the threat model later requires cryptographic isolation from the Cloudflare runtime/account, replace the KEK wrapping boundary with a managed external KMS/HSM and workload identity.

Cloudflare Secrets Store is currently documented as open beta. It is not selected as a hard dependency for the first implementation.

## Rotation and recovery requirements

- Keep a key registry outside D1 that maps key version to the appropriate environment-specific secret.
- New writes use only the active key version.
- Reads select the historical key version explicitly; never silently try arbitrary keys.
- Rotation must first provision the new key, verify access, then rewrap existing DEKs (without decrypting field plaintext) in a controlled batch.
- Retain old key versions until rewrap verification and backup recovery tests pass.
- Maintain a secure offline recovery copy and a documented restore procedure. Loss of the KEK without recovery means permanent loss of protected fields.
- Revocation must account for backups and historical ciphertext; deleting a key is not a substitute for a tested rotation.
- Audit rotation metadata and record counts, never key values or plaintext.

## Synthetic test coverage

`tests/field-encryption.test.mjs` covers:
1. encrypt/decrypt round-trip and absence of plaintext in the envelope;
2. fresh nonce/ciphertext generation for repeated plaintext;
3. AAD binding to field, entity and environment;
4. wrong-key rejection;
5. ciphertext and wrapped-DEK tamper rejection;
6. invalid key size and unsupported envelope version rejection.

The test file is included in the repository's existing `npm run test:pages` glob. The local Node 22 execution of these five tests passed (5 passed, 0 failed). This local run used a temporary copy of the exact source and test contents; the GitHub Actions result must still be checked after the PR update.

## Explicit non-goals / blockers

This spike does not:
- configure any Cloudflare secret or binding;
- change `wrangler.toml` or Pages settings;
- create or alter D1 tables;
- provide an API route or call the helper from runtime handlers;
- implement key rotation/rewrapping or recovery automation;
- encrypt uploaded documents in R2;
- import personal data or run any Production operation.

Before use, add a reviewed server-only key-provider adapter, test Pages Functions runtime compatibility, verify secrets are present per environment, implement audit writes, and complete key rotation/recovery tests. Do not expose decrypted values to browser code except in the authenticated owner-facing response path.
