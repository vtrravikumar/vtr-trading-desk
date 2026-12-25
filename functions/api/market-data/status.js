export async function onRequestGet({ env, data }) {
  if (!data?.identity?.email) {
    return Response.json({ error: "authentication_required" }, { status: 401 });
  }

  const configured = typeof env.UPSTOX_ANALYTICS_TOKEN === "string" &&
    env.UPSTOX_ANALYTICS_TOKEN.trim().length > 0;

  return Response.json({
    provider: "upstox",
    credentialType: "analytics_access_token",
    credentialConfigured: configured,
    connected: false,
    mode: "read_only_market_data",
    environment: env.APP_ENV || "unknown",
    capabilities: {
      historicalCandles: env.APP_ENV === "preview" ? "preview_eod_validation_enabled" : "not_enabled",
      quotes: env.APP_ENV === "production" && env.ENABLE_UPSTOX_LIVE_QUOTES === "true" ? "production_flag_enabled" : "production_only_disabled",
      accountData: "not_in_scope",
      orderExecution: "not_supported"
    },
    message: configured
      ? "Credential is configured. Provider connectivity has not yet been validated."
      : "Upstox Analytics Access Token is not configured."
  });
}
