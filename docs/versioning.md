# Project Versioning

## Current version

The canonical application/project version is stored in the repository-root `VERSION` file. The dashboard displays the same version.

**Current baseline: `0.1.0`** (2026-12-21).

## Version format

Use Semantic Versioning: `MAJOR.MINOR.PATCH`.

- **0.MINOR.PATCH:** pre-1.0 development. Increment MINOR for a meaningful capability or milestone; increment PATCH for compatible fixes, hardening and documentation-only maintenance.
- **1.0.0:** only when the core agreed product scope is implemented, security and operational controls are verified, and the owner approves the stable release.
- After 1.0.0, apply standard SemVer: MAJOR for incompatible changes, MINOR for backward-compatible functionality, PATCH for fixes.

## Release rules

1. Every production release must update `VERSION`, `CHANGELOG.md`, and the dashboard version label in the same change.
2. Create an annotated Git tag `vX.Y.Z` pointing to the production release commit.
3. Production deploys from `main`; Preview deploys from `preview`. Preview-only changes do not change the production version.
4. Never reuse or move a published version tag.
5. Record database migration numbers separately (for example, `0002`). Application versions and database schema versions are different.
6. Each release note records the main capabilities, limitations, migrations and any required operator action.
7. Report the current production version and latest preview commit/version in milestone updates.

## Source of truth

- `VERSION`: current production application version.
- `CHANGELOG.md`: release history.
- Git tags `vX.Y.Z`: immutable release markers.
- `docs/versioning.md`: versioning policy.

