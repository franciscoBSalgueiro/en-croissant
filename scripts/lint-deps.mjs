import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const args = process.argv.slice(2);
const valueFor = (flag, fallback) => {
  const index = args.indexOf(flag);
  return index < 0 ? fallback : resolve(args[index + 1]);
};
const scanRoot = valueFor("--scan-root", repoRoot);
const config = resolve(repoRoot, ".dependency-cruiser.cjs");
const baseline = resolve(repoRoot, ".dependency-cruiser-known-violations.json");
const report = JSON.parse(
  execFileSync(
    resolve(repoRoot, "node_modules/.bin/depcruise"),
    ["--config", config, "--output-type", "json", "src"],
    { cwd: scanRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  ),
);

const edgeId = ({ rule, from, to }) => `${rule.name}|${from}|${to}`;
const violations = report.summary.violations.filter(({ rule }) => rule.severity === "error");
const allIds = [...new Set(violations.map(edgeId))].sort();
if (args.includes("--print-ids")) {
  const ids = args.includes("--legacy-only")
    ? allIds.filter(
        (id) => id.startsWith("legacy-core-utils|") || id.startsWith("legacy-src-bindings|"),
      )
    : allIds;
  console.log(JSON.stringify(ids, null, 2));
  process.exit(0);
}
const allowed = JSON.parse(await readFile(baseline, "utf8"));
if (!Array.isArray(allowed) || allowed.some((entry) => typeof entry !== "string")) {
  throw new Error(`${baseline} must be a JSON array of edge ID strings`);
}
const actual = new Set(allIds);
const known = new Set(allowed);
const allowedPattern =
  /^(legacy-core-utils\|src\/(domain|application)\/[^|]+\|src\/utils\/[^|]+|legacy-src-bindings\|src\/(?!adapters\/|bindings\/)[^|]+\|src\/bindings\/[^|]+)$/;
const malformed = [...known].filter((id) => !allowedPattern.test(id)).sort();
const unlisted = [...actual].filter((id) => !known.has(id)).sort();
const stale = [...known].filter((id) => !actual.has(id)).sort();

if (unlisted.length || stale.length || malformed.length) {
  console.error("Dependency gate differs from .dependency-cruiser-known-violations.json");
  for (const id of malformed) console.error(`Invalid allowlist entry: ${id}`);
  for (const id of unlisted) console.error(`Unlisted: ${id}`);
  for (const id of stale) console.error(`Stale: ${id}`);
  process.exitCode = 1;
} else {
  console.log(`Dependency gate passed (${actual.size} characterized legacy edges).`);
}
