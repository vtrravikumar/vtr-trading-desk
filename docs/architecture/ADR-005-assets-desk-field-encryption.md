# ADR-005 — VTR Assets Desk field encryption and key custody

- **Status:** Accepted design requirement; implementation details subject to security review
- **Date:** 2026-12-27
- **Depends on:** ADR-001 and ADR-004
- **Scope:** Data classification, encryption boundaries, key custody and security acceptance criteria. This is not an implementation or migration authorisation.

## Context

The owner confirmed that personal and bank identifiers must be encrypted in the database. Monetary and measurement figures may remain readable in D1. This distinction is intentional: the owner accepts plaintext numeric financial/asset values for the current private application, while identifiers and personal details must not be exposed by a D1-only disclosure.

Encryption is mandatory before any real household workbook or personal asset data is persisted. Cloudflare Access authentication alone does not provide field-level confidentiality.

## Owner-confirmed data classification

### Encrypted before D1 persistence

- Bank account numbers, account identifiers, customer IDs and branch/account-specific identifiers.
- FD/RD/deposit receipt numbers and policy numbers.
- Certificate, appraisal, invoice and document identifiers where they identify a person or asset.
- Personal identity/contact details and owner-specific identifying information.
- Full property addresses and other precise location details tied to household ownership.
- Sensitive free-text notes, source-row payloads and imported workbook content.
- Original filenames and document metadata where they disclose personal or financial information.
- Any future field classified as personal, account-identifying or document-sensitive.

### Plaintext permitted in D1 by owner decision

- Monetary amounts, balances, costs, premiums, expenses and valuations.
- Currency codes, quantities, weights, dimensions, purity, karat and carat measurements.
- Dates and periods needed for valuation, accounting and history.
- Non-identifying enums, lifecycle states, module/category codes, quality states and source types.
- Opaque random internal IDs and non-sensitive timestamps.

This permission does not authorise plaintext account identifiers, personal details, source-document contents or sensitive free text. Numeric values must not be copied into logs, telemetry or public diagnostics. Access to readable financial values remains owner-authenticated and audited.

### Never expose in logs, URLs or diagnostics

- Plaintext sensitive fields, decrypted payloads, tokens, cookies, encryption keys, document contents or request bodies containing personal data.
- Do not put sensitive values in route parameters, query strings, exception text, analytics events, screenshots, fixtures or GitHub content.
- Audit records identify the actor, action, entity ID, result and timestamp; they do not duplicate protected values.

## Encryption design requirements

1. Encrypt sensitive fields in the Pages Function/Worker before any D1 write. Decrypt only after authentication and authorisation, immediately before constructing an owner-facing response.
2. Use authenticated encryption (AEAD), with AES-256-GCM as the initial candidate subject to implementation review. Nonces must be unique for each encryption under a given key. Never reuse a nonce.
3. Use envelope encryption. A data-encryption key (DEK) encrypts the field or protected payload; a separately managed key-encryption key (KEK) wraps the DEK. D1 stores ciphertext, nonce, wrapped DEK, algorithm, key version and associated-data version only.
4. Bind ciphertext to its context using authenticated additional data (AAD), including environment, table/entity, opaque record ID and field name. A ciphertext copied to another record, field or environment must fail authentication.
5. Key material must never be stored in D1, source control, Pages static assets, client JavaScript, logs or GitHub Actions output. Preview and Production must have distinct key custody and must not decrypt each other's records.
6. The exact KEK custody provider and rotation/recovery mechanism must be selected and reviewed before implementation. A Worker secret may be considered as a runtime-accessible wrapping-key source only after threat-model and operational review; do not assume it is a complete KMS or key-recovery solution.
7. If exact-match lookup is required for an encrypted identifier, use a separately keyed, domain-separated HMAC blind index with a documented normalisation rule. Do not use deterministic encryption or store a duplicate plaintext value. Blind indexes are sensitive metadata and must be access-controlled.
8. Define key versioning, rotation, rewrapping, revocation, backup/restore and recovery before importing real data. Test rotation without losing access to historical ciphertext.
9. Sensitive document files must be encrypted before private object storage. D1 stores only opaque object references and protected metadata. Public buckets and guessable object keys are prohibited.
10. Enforce Cloudflare Access authentication and server-side owner authorisation on every private endpoint. Mutations additionally require same-origin/CSRF protections. CORS is not an authorisation boundary.
11. Return only the fields required by the UI. Never expose ciphertext internals or key metadata to browser code unless strictly required; decryption remains server-side.
12. Record security-relevant reads, writes, exports, failed access and key lifecycle actions in an append-only audit trail without recording sensitive values.

## Existing foundation and gap

The reviewed `functions/_middleware.js` validates Cloudflare Access JWT issuer, audience, expiry, signature and owner email for `/api/*` routes. This is a useful authentication foundation, but it does not implement field-level encryption, key custody, document protection, CSRF controls or a complete audit trail. The public `/api/health` route must remain non-sensitive and must not expose household data.

## Required security tests

- D1 dump inspection confirms all classified sensitive values are ciphertext, not plaintext.
- Wrong key, wrong key version, modified ciphertext, modified nonce and altered AAD all fail closed.
- Preview keys cannot decrypt Production ciphertext and vice versa.
- Unauthenticated and non-owner requests cannot read, mutate, export or enumerate household data.
- Cross-origin mutation attempts are rejected.
- Logs, errors, traces and audit records contain no plaintext sensitive values or secrets.
- Key rotation, backup restore and recovery are exercised against synthetic records.
- Document object access is private, authorised and audited.
- No real personal data is imported until all required tests pass and the owner approves the security gate.

## Consequences

- D1 can support numeric calculations and aggregation without exposing account identifiers or personal details in a raw database disclosure.
- Application code becomes responsible for encryption, decryption, key versioning and safe error handling.
- Exact-match search requires carefully scoped blind indexes or owner-mediated lookup.
- Key custody, recovery and rotation are release blockers, not post-launch tasks.
- This ADR approves the security requirements, not a specific cloud KMS product, production secret change, D1 migration or personal-data import.
