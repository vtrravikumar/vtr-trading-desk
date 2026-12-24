import { mkdir, readFile, writeFile } from "node:fs/promises";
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

const outputDir = resolve(root, "dashboard");
await mkdir(outputDir, { recursive: true });

// Pages serves files from dashboard/, so copy the canonical root VERSION
// into the published asset directory as well as generating build metadata.
const version = (await readFile(resolve(root, "VERSION"), "utf8")).trim();
if (!/^\\d+\\.\\d+\\.\\d+$/.test(version)) {
  throw new Error("Root VERSION must contain a semantic version");
}
await writeFile(resolve(outputDir, "VERSION"), version + "\\n", "utf8");

const output = resolve(outputDir, "build-meta.json");
await writeFile(output, JSON.stringify({ environment, commit, branch }) + "\\n", "utf8");
console.log(`Generated Pages identity assets: v${version}, ${environment} ${commit.slice(0, 7)} (${branch})`);
