# HDFC SKY Integration

**Status:** Candidate integration; discovery and access verification required.  
**Broker:** HDFC Securities Ltd. — HDFC SKY  
**Initial mode:** Read-only account and portfolio integration.

## 1. Why HDFC SKY

HDFC SKY publishes an Open API developer portal and describes API access for trading applications, market data and portfolio-related workflows. Its developer site currently advertises API capabilities including trading, positions, holdings, market data, GTT orders and WebSockets, while several capability tiles are labelled "Coming Soon". Therefore, we must verify the actual APIs enabled for this account and application before designing against them.

- Developer portal: https://developer.hdfcsky.com/
- HDFC SKY Open API overview: https://hdfcsky.com/algo-trading
- HDFC SKY API credential guide: https://hdfcsky.com/blogs/trading-strategies/hdfc-sky-api-key-access-token-generation-guide

Marketing descriptions are not a substitute for the current technical API specification, endpoint reference, sandbox availability or written broker confirmation.

## 2. Integration principle

VTR Trading Desk will use a broker-independent adapter boundary:

```mermaid
flowchart TD
    I[Investment Desk] --> P[Portfolio Service]
    T[Trading Desk] --> S[Signal and Order Workflow]
    P --> B[Broker Adapter Interface]
    S --> R[Risk Wall]
    R --> H[Human Approval Gate]
    H --> B
    B --> A[HDFC SKY Adapter]
    A --> X[HDFC SKY Open API]
```

The rest of the platform must not call HDFC-specific endpoints directly. The adapter translates broker responses into VTR's internal, versioned models.

## 3. Proposed staged integration

### Stage A — Documentation and access discovery
- Review the current HDFC SKY developer documentation.
- Confirm the account is eligible for API access.
- Confirm the available API products and account permissions.
- Confirm authentication, token lifetime, daily session rules and renewal flow.
- Confirm sandbox/paper support and whether order APIs can be disabled during read-only onboarding.
- Confirm static-IP requirements and the applicable retail-algo category with HDFC SKY.
- Confirm market-data licensing and permitted storage/use.

No credentials are required for this stage.

### Stage B — Read-only portfolio connector
Subject to API availability and permission:
- Fetch holdings and positions.
- Fetch available funds/cash and relevant account balances, if exposed.
- Fetch order/trade history for reconciliation.
- Normalise instrument identifiers, quantities, average prices and timestamps.
- Store a timestamped read-only snapshot for Investment Desk analysis.

The connector must not have order placement permission in this stage. If HDFC SKY cannot provide a read-only permission scope, we will not enable an account token in an application that has order capability merely to obtain portfolio data; we will evaluate manual exports or another safe source instead.

### Stage C — Market data
- Verify which market-data APIs and WebSocket streams are currently available.
- Measure coverage, timestamps, latency, rate limits and disconnect behaviour.
- Compare against an independent permitted data source.
- Do not use undocumented endpoints or scrape the consumer website.

### Stage D — Paper execution
- Prefer a broker-provided sandbox/paper environment if one is officially available.
- If unavailable, use an internal simulator and label it clearly as simulated; do not claim that simulated fills are broker fills.
- Implement order lifecycle, idempotency, reconciliation and Risk Wall tests.

### Stage E — Live execution (separate approval only)
Live order placement is not authorised by this design note. It requires current legal/regulatory and broker confirmation, security review, explicit risk limits, static-IP/hosting decisions as applicable, and written owner approval.

## 4. Authentication and credential handling

HDFC SKY's published onboarding guide describes an application API Key and API Secret, user authentication/OTP authorisation, a temporary Request Token returned to the registered redirect URL, and an exchange of that Request Token for an Access Token. The access token is then used in authorised API requests.

Implementation requirements:
- All token exchange and API calls occur server-side.
- Never put API secrets or access tokens in browser JavaScript, GitHub source, Issues, Actions logs or committed configuration.
- Store secrets only in an appropriately protected secret store.
- Use least-privilege scopes if supported.
- Redact tokens and account identifiers from logs.
- Define token expiry, revocation and daily logout handling.
- Require explicit human action for authentication; do not automate OTP capture or store broker passwords.
- Rotate/revoke credentials immediately if exposed.

Never send credentials to ChatGPT or paste them into repository files/issues.

## 5. Regulatory and infrastructure considerations

Retail algorithmic trading requirements in India have changed. NSE implementation standards and FAQs describe API/static-IP and hosting conditions, including distinctions for tech-savvy retail clients and broker-hosted strategies. Exchange guidance also states that the framework became effective from 1 April 2026 and has issued subsequent clarifications.

This matters because the project owner currently has no local always-on environment. We must not assume that a GitHub Actions runner, a generic cloud function or a shared cloud IP is acceptable for live retail-algo order origination.

Before any automated order path is enabled, obtain current written guidance from HDFC SKY on:
- Whether this account is eligible for the intended API usage.
- Whether the intended self-developed strategy is treated as a tech-savvy client algo.
- Who must host the strategy and where order messages must originate.
- Static IP requirements and mapping procedure.
- API order-rate limits, tagging and any exchange registration requirements.
- Whether the proposed hosting and deployment architecture is permitted.

Useful official exchange references:
- NSE implementation standards: https://nsearchives.nseindia.com/content/circulars/INVG67858.pdf
- NSE retail algo FAQs: https://nsearchives.nseindia.com/web/sites/default/files/inline-files/FAQ_Retail%20Algo_03112025_NSE.pdf
- NSE updated retail algo page: https://www.nseindia.com/static/trade/platform-services-non-neat-decision-support-tools-algorithm-trading

These references are for engineering discovery, not legal advice. Requirements can change and must be checked again before deployment.

## 6. Initial adapter contract (proposed)

The internal interface should eventually expose methods such as:
- `get_profile()`
- `get_holdings()`
- `get_positions()`
- `get_funds()`
- `get_orders()`
- `get_trades()`
- `get_quotes()` (only if permitted and supported)
- `place_order()` (disabled until separate approval)
- `cancel_order()` (disabled until separate approval)

Each method must return typed, normalised data plus source timestamps and broker request/correlation identifiers. Unsupported capabilities must be explicit, not silently emulated.

## 7. Questions for HDFC SKY support / developer portal

1. Which API endpoints are currently production-ready for an individual retail customer?
2. Are holdings, positions, funds, orders and trades available today?
3. Is a genuine sandbox or paper-trading environment available?
4. Are market-data REST and WebSocket APIs currently available, and what are their terms and limits?
5. Is API access free for this account, and are there other charges?
6. What are access-token lifetime, refresh/re-authentication and mandatory daily logout requirements?
7. What static IP and hosting requirements apply to this account and intended self-developed strategy?
8. Are there restrictions on scheduled/cloud-hosted research or order systems?

## 8. Current decision

HDFC SKY is selected as the first broker candidate, not yet as an approved execution dependency. The first integration target is read-only portfolio visibility for the Investment Desk. Trading Desk execution remains disabled until paper-trading and compliance gates are satisfied.

## 9. Portal access observation (18 Dec 2026)

The project owner attempted to open the developer portal at `https://developer.hdfcsky.com/` and received an HTTP **502 Bad Gateway** page in the browser. This is an observed gateway/upstream failure, not evidence of an account or credential problem. Public search indexing can still retrieve the portal's landing-page content, but that does not prove the interactive login/application dashboard is healthy or accessible.

Next steps:
- Retry the portal later, preferably in a fresh tab; do not change account credentials or browser security settings based solely on this 502.
- If it persists, contact HDFC SKY support at `skysupport@hdfcsky.com` or `1800 121 2109` and ask specifically whether the developer portal and individual API application onboarding are operational.
- Ask support to confirm which APIs are actually live for retail accounts. The public portal currently labels Trading, Position, Holding, Market Data, GTT and WebSocket tiles as "Coming Soon"; HDFC's separate marketing/blog pages describe API workflows more broadly. Treat endpoint availability as unverified until the developer documentation or support confirms it.

Reference: https://hdfcsky.com/contact-us


## 10. Public documentation verification (18 Dec 2026)

Public documentation review found a Demat Holdings endpoint reference at `GET /oapi/v1/holdings` in the developer documentation. However, the public developer landing page still labels Holding API, Position API, Trading API, Market Data API and WebSockets as "Coming Soon". HDFC's published API guide describes portfolio access and API-key/access-token authentication, but it does not establish that this specific retail account has an independently read-only permission scope.

**Decision:** Treat the Holdings endpoint as technically documented but production availability, account entitlement and read-only isolation as **unverified**. Do not generate credentials or connect an account until HDFC confirms in writing:
1. The Holdings endpoint is live for this individual retail account and the exact API product/application is enabled.
2. Holdings can be granted without order placement/modify/cancel permissions, or a genuinely isolated read-only credential/scope exists.
3. Authentication/token lifetime, refresh, daily session/logout and rate limits.
4. Data storage, internal use and any market-data entitlement/charges.

If read-only isolation cannot be guaranteed, do not connect the broker account. Use owner-initiated broker CSV/contract-note exports through a manual import workflow with explicit provenance and reconciliation. No broker password, OTP, API secret or access token should be pasted into chat or committed to GitHub.

**Market-data decision:** Do not rely on HDFC SKY Market Data API for M0/M1. The portal currently marks it Coming Soon. Use the provider-neutral EOD market-data contract in [Market Data and Liquidity Policy](../research/market-data-and-liquidity-policy.md); any NSE public-report automation requires confirmation of permitted use or a suitable licence.

References:
- https://developer.hdfcsky.com/
- https://developer.hdfcsky.com/sky-docs/docs/portfolio/fetchdematholdings
- https://hdfcsky.com/blogs/trading-strategies/hdfc-sky-open-api-guide
- https://hdfcsky.com/blogs/trading-strategies/hdfc-sky-api-key-access-token-generation-guide
