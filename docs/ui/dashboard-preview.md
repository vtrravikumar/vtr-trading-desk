# Dashboard UI preview

The first browser dashboard lives at `dashboard/index.html`.

## Scope

- Investment Desk, Trading Desk and System Health views.
- Responsive dark terminal-style layout.
- Illustrative portfolio chart and allocation visual.
- Approved Trading Desk capital split and risk policy displayed.
- Current component readiness and data-policy status.

## Data and authority boundaries

This is a static UI prototype. All portfolio values and chart series are illustrative. It does not load personal holdings, fetch market data, generate signals, connect to a broker, or place orders. It must not be treated as a live portfolio view or trading recommendation.

The dashboard intentionally labels unavailable or unverified data rather than implying it is zero or complete. Trading and live execution remain disabled.

## Preview

Cloudflare Pages serves the `dashboard/` directory as the site root. The repository includes a Wrangler Pages configuration (`wrangler.toml`) with `dashboard` as the build output directory. Configure the Cloudflare Pages Git integration to use `main` for production and `preview` for non-production branches. No build step or external JavaScript dependency is required.

## Next integration steps

1. Add a controlled preview deployment so the owner can open the UI through a browser.
2. Replace sample portfolio cards with reconciled Investment Desk API data and explicit completeness/freshness metadata.
3. Connect Trading Desk strategy configuration and backtest results after the deterministic backtesting foundation is validated.
4. Add authentication and owner-only access before exposing personal portfolio information.
