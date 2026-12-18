# VTR Trading Desk — Project Charter

## 1. Purpose

Build a transparent, AI-assisted trading research platform in which specialised AI agents help discover and challenge ideas while deterministic software validates strategies, enforces risk limits and controls any order workflow.

The platform must make it possible to answer, after the fact:

- What information was available at the time?
- Which strategy and rule versions were used?
- What did each agent propose and why?
- Which checks passed, failed or reduced an order?
- Who approved an action?
- What was sent to the broker and what actually filled?
- How did the resulting position and portfolio change?

## 2. Goals

- Create a reliable and auditable research workflow.
- Separate AI-generated reasoning from deterministic calculations and controls.
- Build reproducible historical testing with realistic trading costs.
- Demonstrate strategy behaviour in paper trading before any live deployment.
- Keep the platform provider-agnostic and modular.
- Make development possible primarily through GitHub, without requiring a personal local environment in early phases.

## 3. Non-goals for the initial release

- Guaranteed or target investment returns.
- Unsupervised live trading.
- High-frequency or latency-sensitive trading.
- AI-generated orders bypassing deterministic risk controls.
- Complex multi-asset support before the initial market and instrument scope is agreed.
- Treating backtest results as proof of future profitability.

## 4. Operating assumptions

These are planning assumptions, not irreversible decisions:

- Initial market focus: to be confirmed before Phase 1 implementation.
- Initial instrument universe: liquid cash-equity instruments are a candidate, subject to explicit selection.
- Initial mode: research only, then backtesting, then paper trading.
- AI providers: interchangeable; no provider is trusted as a source of market truth.
- Development: GitHub repository, Issues, pull requests, Actions and hosted environments where appropriate.
- Human role: project owner approves scope, risk policy and phase gates.

## 5. Design principles

### Separation of duties
AI agents research and critique. Code calculates, validates and enforces. Humans authorise changes in risk appetite and any transition to live operation.

### Deterministic safety
Risk checks must be deterministic, testable, versioned and independent of AI output. The safe response to uncertain conditions is to block.

### Evidence and provenance
Each research claim and trading idea must identify its source, publication/event time, retrieval time and confidence/limitations. Missing evidence must be represented as missing, never invented.

### Reproducibility
A backtest or decision record must include the data snapshot/version, strategy version, parameters, cost assumptions and software version necessary to reproduce it.

### Least privilege
Every component receives only the permissions it needs. Research agents have no broker credentials. The risk service is not writable by agents. Live execution credentials, if ever approved, are isolated.

### Progressive autonomy
Capabilities are introduced only after the preceding phase has passed its acceptance gate. Paper trading does not automatically authorise live trading.

## 6. Success measures

The project is successful when it can demonstrate:

- Complete provenance for research ideas and test results.
- Repeatable backtests with explicit assumptions and costs.
- No look-ahead leakage in the validation pipeline.
- Deterministic risk checks with comprehensive positive and negative tests.
- Paper orders reconciled with broker/simulator records.
- Reliable monitoring, recovery and incident handling.
- Clear evidence supporting any decision to continue, revise or abandon a strategy.

Profitability is not a guaranteed success measure and must never be inferred from a small or selectively chosen sample.

## 7. Governance

The project owner approves:
- Market and instrument scope.
- Risk limits and any changes to them.
- Strategy promotion between lifecycle stages.
- Broker and data-provider selection.
- Any live-trading pilot.

No AI agent may approve its own strategy, modify risk limits, or authorise live trading.

## 8. Current status

The project is in Phase 0: Foundation. This charter describes intended design and controls; it does not claim that implementation exists.
