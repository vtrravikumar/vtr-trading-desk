export async function onRequestGet({ env, data }) {
  if (!data?.identity?.email) {
    return Response.json({ error: "authentication_required" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const commit = String(env.CF_PAGES_COMMIT_SHA || env.BUILD_COMMIT_SHA || "");
  const environment = String(env.APP_ENV || "").toLowerCase() === "production" ? "production" : "preview";
  return Response.json({ environment, commit, branch: String(env.CF_PAGES_BRANCH || "") }, { headers: { "Cache-Control": "no-store" } });
}
