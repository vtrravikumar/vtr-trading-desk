# ADR 0001: GitHub-First Development

- **Status:** Accepted
- **Date:** 2026-12-18
- **Decision owners:** Project owner

## Context

The project owner currently has no access to a local development environment. The project should therefore be documented and built primarily through GitHub and browser-accessible tools.

## Decision

Use GitHub as the primary project workspace:
- Markdown documentation and architecture decisions live in the repository.
- Issues define and track work.
- Pull requests review meaningful code and policy changes.
- GitHub Actions run tests and bounded automation.
- GitHub-hosted development environments may be used when interactive tooling is necessary.
- Dedicated hosted infrastructure will be evaluated for persistent services in later phases.

A personal local development environment is not a prerequisite for Phase 0 or the initial research workflows.

## Consequences

### Benefits
- No initial workstation setup.
- Centralised history and review.
- Reproducible checks through CI.
- Clear collaboration and audit trail.

### Trade-offs
- Hosted runners have time, storage and usage limits.
- Secrets and permissions need careful configuration.
- Long-running processes cannot rely on ordinary CI jobs.
- Some broker/data-provider integrations may require external hosted infrastructure.

## Revisit when

Phase 1 requires persistent state or Phase 3 requires always-on paper trading. The decision should then compare GitHub-hosted tools with dedicated managed services.
