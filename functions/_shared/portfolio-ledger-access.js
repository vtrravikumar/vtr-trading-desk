/**
 * Portfolio transaction writes are enabled by environment, never by request input.
 * Preview preserves its existing owner-authenticated workflow. Production requires
 * a separate, explicit deployment flag and the configured owner identity.
 */
export function canWritePortfolioLedger(env, data) {
  const email = String(data?.identity?.email || "").trim().toLowerCase();
  const owner = String(env?.OWNER_EMAIL || "").trim().toLowerCase();
  if (!email || !owner || email !== owner) return false;
  if (env?.ENABLE_INVESTMENT_LEDGER !== "true") return false;
  if (env?.APP_ENV === "preview") return true;
  if (env?.APP_ENV === "production") return env?.ENABLE_PRODUCTION_LEDGER_WRITES === "true";
  return false;
}
