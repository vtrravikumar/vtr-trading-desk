# VTR Trading Desk — Project Charter

## 1. Purpose

Build a transparent, AI-assisted platform for investment portfolio decision support and systematic trading research. The platform has two separate operating desks: an Investment Desk for long-term portfolio monitoring and decision support, and a Trading Desk for systematic swing and positional strategy research.

Specialised AI agents help discover and challenge ideas while deterministic software validates strategies, enforces risk limits and controls any order workflow.

The platform must make it possible to answer, after the fact:
- What information was available at the time?
- Which strategy and rule versions were used?
- What did each agent propose and why?
- Which checks passed, failed or reduced an order?
- Who approved an action?
- What was sent to the broker and what actually filled?
- How did the resulting position and portfolio change?

## 2. Goals

- Create reliable, auditable investment research and trading workflows.
- Keep Investment Desk and Trading Desk mandates, ledgers, capital, risk budgets and performance attribution separate.
- Separate AI-generated reasoning from deterministic calculations and controls.
- Build reproducible historical testing with realistic trading costs.
- Demonstrate strategy behaviour in paper trading before any live deployment.
- Keep broker and AI providers modular.
- Make development possible primarily through GitHub, without requiring a personal local environment in early phases.

## 3. Non-goals for the initial release

- Guaranteed or target investment returns.
- Unsupervised live trading.
- High-frequency or latency-sensitive trading.
- AI-generated orders bypassing deterministic risk controls.
- Automatic changes to the user's investment portfolio.
- Treating backtest results as proof of future profitability.

## 4. Operating assumptions

- Initial market focus and instrument universe require final confirmation.
- Initial mode: read-only portfolio analysis and research, then backtesting, then paper trading.
- Investment Desk begins read-only; every portfolio action requires explicit human approval.
- Trading Desk supports swing and positional strategies with separate strategy definitions and reporting.
- AI approach is hybrid: self-hosted/open-weight inference where suitable, with controlled cloud fallback.
- AI is asynchronous; deterministic code handles market-data processing, signals, risk and execution.
- Development uses GitHub, Issues, pull requests, Actions and hosted environments where appropriate.
- The project owner approves scope, risk policy, strategy promotion and phase gates.

## 5. Design principles

### Separation of duties
AI agents research and critique. Code calculates, validates and enforces. Humans authorise portfolio actions, risk-policy changes and any transition to live operation.

### Desk separation
Investment and Trading desks may share approved reference data and research infrastructure, but do not silently share capital, positions, ledgers, P&L, mandates or risk budgets. Aggregate exposure may be shown for oversight.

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

- Complete provenance for research ideas and test results.
- Repeatable backtests with explicit assumptions and costs.
- No look-ahead leakage in the validation pipeline.
- Deterministic risk checks with comprehensive positive and negative tests.
- Reconciled paper orders and fills.
- Reliable monitoring, recovery and incident handling.
- Separate, understandable Investment Desk and Trading Desk reports.
- Clear evidence supporting any decision to continue, revise or abandon a strategy.

Profitability is not guaranteed and must never be inferred from a small or selectively chosen sample.

## 7. Governance

The project owner approves:
- Market and instrument scope.
- Investment Desk classification and portfolio policy.
- Trading strategy promotion and numerical risk limits.
- Risk-policy changes.
- Broker and data-provider selection.
- Any live-trading pilot.

No AI agent may approve its own strategy, modify risk limits, authorise portfolio actions or authorise live trading.

## 8. Current status

The project is in Phase 0: Foundation. The operating mandates are documented in [Operating Mandates](mandates/operating-mandates.md). This charter describes intended design and controls; it does not claim that implementation exists.
