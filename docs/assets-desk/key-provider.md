# Pages Function key-provider adapter

- **Status:** Server-side adapter prototype; no secret configured
- **Date:** 2026-12-27

`functions/lib/asset-key-provider.js` resolves the active envelope key from the Pages Function environment object. It does not read request parameters, cookies, browser storage, or D1. It accepts only the explicit `APP_ENV` values `preview` and `production`, and fails closed when the environment or secret is missing.

## Expected secret binding

- Secret name: `ASSET_KEK_V1`
- Value: base64 encoding of exactly 32 cryptographically random bytes.
- Preview and Production must receive independently generated, different values.
- Do not put the secret in `wrangler.toml`, source control, GitHub Actions variables, D1, a browser bundle, or chat.
- Provision through the Cloudflare Pages project's environment-specific secret settings or an approved secret-management workflow.
- Do not configure Production until separately approved.

The adapter returns the environment, secret value and key version to server-side code only. The returned value must never be serialized into an API response, audit event or log.

## Current limitation

The adapter is not called by an API route yet. No runtime secret is configured and no test proves the Cloudflare dashboard binding exists. This commit does not change Wrangler configuration or any Cloudflare environment.

Before any household data use:
1. Provision a Preview-only synthetic key in the Cloudflare Pages Preview environment.
2. Verify the Pages Functions runtime receives the secret and that the key is never exposed to client code.
3. Add a protected, owner-authenticated synthetic round-trip integration test.
4. Verify Preview and Production cannot decrypt one another's ciphertext.
5. Add versioned key registry and rotation/recovery procedure before storing persistent encrypted fields.
6. Conduct security review of every read/write route and ensure no raw values reach logs or telemetry.

The key provider's unit tests use only a deterministic synthetic test key and do not require Cloudflare access.
