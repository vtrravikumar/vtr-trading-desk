import { mkdir, writeFile } from "node:fs/promises";

const commit = String(process.env.CF_PAGES_COMMIT_SHA || process.env.GITHUB_SHA || "").trim();
const branch = String(process.env.CF_PAGES_BRANCH || process.env.GITHUB_REF_NAME || "").trim();
const environment = branch === "main" ? "production" : "preview";
if (!/^[0-9a-f]{40}$/i.test(commit)) {
  throw new Error("CF_PAGES_COMMIT_SHA must be available during the Pages build");
}
await mkdir("dashboard", { recursive: true });
await writeFile("dashboard/build-meta.json", JSON.stringify({ environment, commit, branch }) + "\n", "utf8");
