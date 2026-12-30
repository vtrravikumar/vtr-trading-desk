const JWKS_CACHE = new Map();

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

function decodeJsonPart(value) {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value)));
}

async function getJwks(issuer) {
  const url = `${issuer}/cdn-cgi/access/certs`;
  if (!JWKS_CACHE.has(url)) {
    const pending = fetch(url, { headers: { Accept: "application/json" } })
      .then((response) => {
        if (!response.ok) throw new Error("Unable to retrieve Access signing keys");
        return response.json();
      });
    JWKS_CACHE.set(url, pending);
  }
  return JWKS_CACHE.get(url);
}

async function verifyAccessJwt(token, env) {
  const teamDomain = String(env.CF_ACCESS_TEAM_DOMAIN || "").replace(/\/$/, "");
  const audience = String(env.CF_ACCESS_AUD || "");
  const ownerEmail = String(env.OWNER_EMAIL || "").trim().toLowerCase();
  if (!teamDomain || !audience || !ownerEmail) {
    throw new Error("Access authentication is not configured");
  }
  const issuer = teamDomain.startsWith("https://") ? teamDomain : `https://${teamDomain}`;
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Malformed Access token");
  const header = decodeJsonPart(parts[0]);
  const claims = decodeJsonPart(parts[1]);
  if (header.alg !== "RS256" || !header.kid) throw new Error("Unsupported Access token");
  if (claims.iss !== issuer) throw new Error("Invalid token issuer");
  const now = Math.floor(Date.now() / 1000);
  if (typeof claims.exp !== "number" || claims.exp <= now) throw new Error("Expired Access token");
  if (typeof claims.nbf === "number" && claims.nbf > now + 60) throw new Error("Access token not active");
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(audience)) throw new Error("Invalid Access audience");
  if (String(claims.email || "").trim().toLowerCase() !== ownerEmail) {
    throw new Error("Access identity is not authorised");
  }
  const jwks = await getJwks(issuer);
  const jwk = (jwks.keys || []).find((key) => key.kid === header.kid);
  if (!jwk) {
    JWKS_CACHE.delete(`${issuer}/cdn-cgi/access/certs`);
    throw new Error("Unknown Access signing key");
  }
  const publicKey = await crypto.subtle.importKey(
    "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5", publicKey, decodeBase64Url(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  );
  if (!valid) throw new Error("Invalid Access signature");
  return { email: ownerEmail };
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  // Machine-to-machine Goodreturns ingestion is authenticated by its dedicated\n  // bearer secret in the endpoint handler. Bypass interactive Access only for\n  // this exact POST route; all other API paths remain Access-protected.\n  if (url.pathname === "/api/assets/jewellery/rates/ingest" && request.method === "POST") {\n    return next();\n  }\n  if (url.pathname === "/api/health") {
    return Response.json({ status: "ok", service: "vtr-trading-desk-api", data: "not-connected" });
  }
  if (!url.pathname.startsWith("/api/")) return next();
  // Cloudflare Access may inject the assertion header at the origin. For
  // browser-originated Pages Function requests, also accept the Access
  // session cookie so same-origin fetches can authenticate after login.
  const cookieToken = (request.headers.get("Cookie") || "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("CF_Authorization="))
    ?.slice("CF_Authorization=".length);
  const token = request.headers.get("Cf-Access-Jwt-Assertion") || cookieToken;
  if (!token) return Response.json({ error: "authentication_required" }, { status: 401 });
  try {
    const identity = await verifyAccessJwt(token, env);
    context.data = { identity };
    return next();
  } catch (error) {
    // Keep the response free of token/claim contents. The reason code is
    // intentionally limited to a fixed set so the owner can diagnose config.
    const message = String(error?.message || "");
    let reason = "token_validation_failed";
    if (message === "Access authentication is not configured") reason = "access_config_missing";
    else if (message === "Invalid token issuer") reason = "issuer_mismatch";
    else if (message === "Invalid Access audience") reason = "audience_mismatch";
    else if (message === "Access identity is not authorised") reason = "identity_mismatch";
    else if (message === "Unable to retrieve Access signing keys") reason = "jwks_unavailable";
    else if (message === "Unknown Access signing key") reason = "unknown_signing_key";
    else if (message === "Invalid Access signature") reason = "signature_invalid";
    else if (message === "Expired Access token") reason = "token_expired";
    else if (message === "Malformed Access token" || message === "Unsupported Access token") reason = "token_format_invalid";
    console.error("Cloudflare Access JWT validation failed:", reason);
    return Response.json({ error: "unauthorised" }, { status: 403 });
  }
}
