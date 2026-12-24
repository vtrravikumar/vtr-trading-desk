# Paper-trading API — Preview foundation

All routes are protected by the Cloudflare Access middleware. The endpoints are simulation-only and never submit broker orders.

## Read paper account summary

`GET /api/paper/summary`

Returns the two strategy-family accounts, cash balances, open-position counts and global pause/kill-switch state. Before initialisation it returns `status: "uninitialised"`; partial account state is reported as incomplete. It does not create records.

## Initialise the Preview paper accounts

`POST /api/paper/summary`

Requires:
- A valid Cloudflare Access session for the configured owner.
- Same-origin `Origin` header.
- `Content-Type: application/json`.
- Body: `{"action":"initialise_preview_accounts"}`.

The action creates Swing and Positional accounts with ₹1,25,000 each, matching initial-funding ledger entries, audit events and a default inactive control record in one D1 batch. It is safe to repeat after successful initialisation. Partial pre-existing state is not repaired automatically and returns HTTP 409.

**Deployment boundary:** apply migration `0002_paper_trading_foundation.sql` to Preview D1 before calling the endpoint. Do not apply it to Production D1 as part of this milestone. No strategy is activated and no paper order execution is implemented by this endpoint.


## Pause and kill-switch controls

`POST /api/paper/control`

All requests require the same owner Cloudflare Access session, same-origin JSON request and an idempotency key. The body must contain:
- `action`: `pause_entries`, `resume_entries`, `activate_kill_switch` or `clear_kill_switch`.
- `reason`: non-empty operator reason (maximum 300 characters).
- `expectedVersion`: current control version for optimistic concurrency.
- `idempotencyKey`: unique 16–128 character request key.

Activating the kill switch also pauses entries. Clearing it deliberately leaves entries paused; a separate resume action is required. Resume is rejected while the kill switch remains active. Every successful change is versioned and appended to the audit event ledger. Stale versions return HTTP 409; repeated idempotency keys replay the original result.
