# GitHub-First Development Workflow

## Objective

Develop and maintain VTR Trading Desk without requiring the project owner to install a local toolchain during the initial phases.

## Preferred workflow

1. Keep specifications, decisions and plans in repository Markdown.
2. Track implementation tasks as GitHub Issues with explicit acceptance criteria.
3. Make changes through GitHub's web editor or a GitHub-integrated coding agent.
4. Use a feature branch and pull request for meaningful changes.
5. Run checks through GitHub Actions.
6. Review diffs and workflow results in the browser.
7. Merge only after review and required checks pass.

Direct commits to `main` may be used for small documentation-only bootstrap changes. Application code and safety-critical changes should use pull requests.

## Where work runs

- Documentation: GitHub repository.
- Unit tests and bounded batch jobs: GitHub Actions, subject to runtime and usage constraints.
- Interactive coding: GitHub Codespaces or another browser-hosted development environment, if needed and available.
- Long-running services: a dedicated hosted runtime may be required in later phases. GitHub Actions is not a 24/7 process host.

## Secrets and security

- Never commit API keys, broker credentials, access tokens, account numbers or private personal data.
- Use GitHub Actions secrets/environments or a suitable secret manager.
- Use separate credentials per environment and least-privilege permissions.
- Never expose secrets in logs, artefacts, prompts or issue comments.
- Do not give research agents execution credentials.
- Protect the default branch with review and checks when implementation begins.

## Documentation conventions

- Record material design changes as ADRs in `docs/decisions/`.
- Label proposed features as proposed until implemented and tested.
- Every implementation issue needs scope, acceptance criteria, test expectations and security/risk considerations.
- Record known limitations and operational dependencies.
- Keep phase status current; do not mark a phase complete based on intention alone.

## Local environment policy

A local environment is optional, not assumed. Introduce one only when a specific task cannot reasonably be completed or validated in GitHub-hosted tooling. Explain the reason and offer a browser-based alternative where practical before asking the owner to install anything.
