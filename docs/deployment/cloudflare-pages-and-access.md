# Cloudflare Pages deployment and access

## Environments

- Production: `main` → `trading.vtrrk.in`
- Development: `preview` → the branch-specific `*.vtr-trading-desk.pages.dev` URL
- Keep production and preview data stores separate.

In Pages → Settings → Builds & deployments, set `main` as the production branch and enable preview deployments for the `preview` branch (or all non-production branches if branch filtering is unavailable).

## Cloudflare Access

Create a self-hosted Access application for `trading.vtrrk.in` and allow only the owner's exact email identity. Do not use a broad email-domain allow rule. Protect the preview URL with a separate Access application/policy or an equivalent owner-only policy.

The Pages Functions API also validates the Cloudflare Access JWT. Configure these production and preview environment variables independently:

- `CF_ACCESS_TEAM_DOMAIN`: team domain, e.g. `your-team.cloudflareaccess.com` (without a path)
- `CF_ACCESS_AUD`: the Access application's AUD tag
- `OWNER_EMAIL`: exact owner email allowed to use the API

The API rejects requests when these values are missing or invalid. Never place secrets in the frontend or commit them to Git.

## D1

Create separate D1 databases for production and preview. Bind the production database as `TRADING_DB` in the Pages project production settings, and the preview database with the same binding name in preview settings. Apply `migrations/0001_portfolio_foundation.sql` to each database separately.

## API endpoints

- `GET /api/health`: non-sensitive service status only.
- `GET /api/portfolio/summary`: Cloudflare Access authenticated; reports no data until a reconciled snapshot exists.

No personal portfolio data, broker credentials, market data or order execution are included in this foundation. Do not import personal holdings until Access and the D1 binding are configured and verified.
