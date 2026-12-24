import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const git = (args) => {
  try {
    return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  } catch {
    return "";
  }
};

const commit = String(process.env.CF_PAGES_COMMIT_SHA || process.env.GITHUB_SHA || git(["rev-parse", "HEAD"])).trim();
const branch = String(process.env.CF_PAGES_BRANCH || process.env.GITHUB_REF_NAME || git(["branch", "--show-current"])).trim();
const environment = branch === "main" ? "production" : "preview";

if (!/^[0-9a-f]{40}$/i.test(commit)) {
  throw new Error("Unable to determine the 40-character deployment commit SHA");
}
if (!branch) {
  throw new Error("Unable to determine the deployment branch");
}

const output = resolve(root, "dashboard", "build-meta.json");
await mkdir(dirname(output), { recursive: true });
await writeFile(output, JSON.stringify({ environment, commit, branch }) + "\n", "utf8");
console.log(`Generated ${output}: ${environment} ${commit.slice(0, 7)} (${branch})`);
