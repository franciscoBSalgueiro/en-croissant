#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const allowlistPath = ".dependency-cruiser-known-violations.json";
const zeroSha = /^0+$/;

export function findUnauthorizedAdditions(base, current, authorized = []) {
  const before = new Set(base);
  const permitted = new Set(authorized);
  return [...new Set(current)].filter((entry) => !before.has(entry) && !permitted.has(entry));
}

function parseAllowlist(contents, source) {
  let value;
  try {
    value = JSON.parse(contents);
  } catch (error) {
    throw new Error(`${source} is not valid JSON: ${error.message}`);
  }
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) {
    throw new Error(`${source} must be a JSON array of violation IDs`);
  }
  return value;
}

function git(args) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

export async function scanLegacyBaseline(comparisonSha) {
  const scratch = await mkdtemp(join(tmpdir(), "deps-history-"));
  try {
    const archive = execFileSync("git", ["archive", comparisonSha, "src", "tsconfig.json"], {
      maxBuffer: 128 * 1024 * 1024,
    });
    execFileSync("tar", ["-x", "-C", scratch], { input: archive });
    await symlink(join(process.cwd(), "node_modules"), join(scratch, "node_modules"), "dir");
    const scanner = new URL("./lint-deps.mjs", import.meta.url).pathname;
    const result = execFileSync(
      process.execPath,
      [scanner, "--scan-root", scratch, "--print-ids", "--legacy-only"],
      {
        cwd: process.cwd(),
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    const start = result.indexOf("[");
    const end = result.lastIndexOf("]");
    if (start < 0 || end < start)
      throw new Error("Legacy baseline scan did not return a JSON ID array.");
    return parseAllowlist(result.slice(start, end + 1), `legacy scan at ${comparisonSha}`);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

export async function checkHistory(comparisonSha, authorized = []) {
  if (!comparisonSha || zeroSha.test(comparisonSha)) {
    console.log("Skipping dependency history comparison: no usable comparison SHA was provided.");
    return 0;
  }

  try {
    git(["cat-file", "-e", `${comparisonSha}^{commit}`]);
  } catch {
    console.log(`Skipping dependency history comparison: ${comparisonSha} is unavailable.`);
    return 0;
  }

  let baseContents;
  let base;
  try {
    baseContents = git(["show", `${comparisonSha}:${allowlistPath}`]);
  } catch {
    console.log(`Building exact legacy baseline from source at ${comparisonSha}.`);
    base = await scanLegacyBaseline(comparisonSha);
  }
  const currentContents = await readFile(allowlistPath, "utf8");
  base ??= parseAllowlist(baseContents, `${comparisonSha}:${allowlistPath}`);
  const current = parseAllowlist(currentContents, allowlistPath);
  const additions = findUnauthorizedAdditions(base, current, authorized);

  if (additions.length) {
    console.error("Dependency allowlist additions require an authorized allowlist-restore PR:");
    for (const entry of additions) console.error(`  ${entry}`);
    return 1;
  }

  console.log("Dependency history check passed: no unauthorized allowlist additions.");
  return 0;
}

async function main() {
  const args = process.argv.slice(2);
  const sha = args.shift();
  let authorized = [];
  if (args.length) {
    if (args.length !== 2 || args[0] !== "--allow-additions-json") {
      throw new Error(
        "Usage: node scripts/lint-deps-history.mjs <sha> [--allow-additions-json <path>]",
      );
    }
    authorized = parseAllowlist(await readFile(args[1], "utf8"), args[1]);
  }
  return checkHistory(sha, authorized);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .then((status) => {
      process.exitCode = status;
    })
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
