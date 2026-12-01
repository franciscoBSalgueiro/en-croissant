import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { scanLegacyBaseline } from "./lint-deps-history.mjs";

const allowlistPath = ".dependency-cruiser-known-violations.json";
const run = (command, args) =>
  execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const gh = (endpoint) => JSON.parse(run("gh", ["api", endpoint]));

export function pullMatchesEvent(pull, context) {
  if (!pull.labels?.some(({ name }) => name === "allowlist-restore")) return false;
  if (pull.base?.repo?.full_name !== context.repository) return false;

  if (context.eventName === "pull_request") {
    return (
      pull.head?.repo?.full_name === context.pullHeadRepo &&
      pull.base.ref === context.baseRef &&
      pull.head.sha === context.pullHeadSha
    );
  }
  if (context.eventName !== "push") return false;
  if (context.refName === "master") {
    return (
      pull.merged === true &&
      pull.base.ref === "master" &&
      context.firstParentCommits.has(pull.merge_commit_sha)
    );
  }
  return (
    pull.head?.repo?.full_name === context.repository &&
    pull.head.sha === context.pushSha &&
    pull.head.ref === context.refName &&
    pull.base.ref === "master"
  );
}

export function additionsComparedTo(before, after) {
  const known = new Set(before);
  return [...new Set(after)].filter((entry) => !known.has(entry));
}

export function usableComparisonSha(sha) {
  return typeof sha === "string" && sha.length > 0 && !/^0+$/.test(sha);
}

export function comparisonForEvent(
  context,
  { fetch = () => {}, mergeBase = () => "", exists = () => true } = {},
) {
  let sha = "";
  if (context.eventName === "pull_request") {
    fetch(context.baseRef);
    sha = mergeBase(`origin/${context.baseRef}`, "HEAD");
  } else if (context.eventName === "push" && context.refName === "master") {
    sha = context.pushBefore;
  } else if (context.eventName === "push") {
    fetch("master");
    sha = mergeBase("origin/master", "HEAD");
  } else if (context.eventName === "workflow_dispatch") {
    sha = context.dispatchSha;
  }
  return usableComparisonSha(sha) && exists(sha) ? sha : "";
}

export function authorizedEntriesForPulls(pulls, context, landed, additionsByPull) {
  const allowed = new Set();
  for (const pull of pulls) {
    if (!pullMatchesEvent(pull, context)) continue;
    for (const entry of additionsByPull.get(pull.number) ?? []) {
      if (landed.has(entry)) allowed.add(entry);
    }
  }
  return [...allowed].sort();
}

export function additionsAuthorizedByLandedMerges(commitDeltas, additionsByMerge, eligibleMerges) {
  const candidates = new Set();
  const denied = new Set();
  for (const { commit, additions } of commitDeltas) {
    for (const entry of additions) {
      if (eligibleMerges.has(commit) && additionsByMerge.get(commit)?.has(entry))
        candidates.add(entry);
      else denied.add(entry);
    }
  }
  return [...candidates].filter((entry) => !denied.has(entry)).sort();
}

function parseArray(value, description) {
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) {
    throw new Error(`${description} must be a JSON array of violation IDs`);
  }
  return value;
}

function associatedPullNumbers(context) {
  if (context.eventName === "pull_request") return [context.pullNumber];
  if (context.eventName !== "push") return [];

  let commits;
  if (context.refName === "master" && !/^0+$/.test(context.pushBefore)) {
    commits = run("git", [
      "rev-list",
      "--first-parent",
      `${context.pushBefore}..${context.pushSha}`,
    ])
      .split("\n")
      .filter(Boolean);
  } else {
    commits = [context.pushSha];
  }
  const numbers = new Set();
  for (const commit of commits) {
    for (const pull of gh(`repos/${context.repository}/commits/${commit}/pulls`))
      numbers.add(pull.number);
  }
  return [...numbers];
}

async function idsAt(sha) {
  try {
    return parseArray(
      JSON.parse(run("git", ["show", `${sha}:${allowlistPath}`])),
      `${sha}:${allowlistPath}`,
    );
  } catch (error) {
    if (/spawnSync git|Command failed/.test(error.message)) return scanLegacyBaseline(sha);
    throw error;
  }
}

async function pullAddedEntries(pull) {
  const baseSha = pull.base.sha;
  const headSha = pull.head.sha;
  run("git", [
    "fetch",
    "origin",
    `refs/pull/${pull.number}/head:refs/remotes/pull/${pull.number}/head`,
  ]);
  const mergeBase = run("git", ["merge-base", baseSha, headSha]);
  const [before, after] = await Promise.all([
    idsAt(mergeBase),
    Promise.resolve(
      parseArray(
        JSON.parse(run("git", ["show", `${headSha}:${allowlistPath}`])),
        `${headSha}:${allowlistPath}`,
      ),
    ),
  ]);
  return additionsComparedTo(before, after);
}

export async function collectAuthorizedAdditions(context, comparisonSha, currentAllowlist) {
  if (
    !["pull_request", "push"].includes(context.eventName) ||
    !comparisonSha ||
    /^0+$/.test(comparisonSha)
  )
    return [];
  try {
    run("git", ["cat-file", "-e", `${comparisonSha}^{commit}`]);
  } catch {
    return [];
  }

  const baseline = await idsAt(comparisonSha);
  const landed = new Set(additionsComparedTo(baseline, currentAllowlist));
  if (!landed.size) return [];
  const numbers = associatedPullNumbers(context);
  const pulls = [];
  const additionsByPull = new Map();
  const additionsByMerge = new Map();
  const eligibleMerges = new Set();
  for (const number of numbers) {
    const pull = gh(`repos/${context.repository}/pulls/${number}`);
    if (!pullMatchesEvent(pull, context)) continue;
    pulls.push(pull);
    const additions = await pullAddedEntries(pull);
    additionsByPull.set(number, additions);
    if (context.refName === "master") {
      eligibleMerges.add(pull.merge_commit_sha);
      additionsByMerge.set(pull.merge_commit_sha, new Set(additions));
    }
  }
  if (context.refName === "master") {
    const commitDeltas = [];
    let previous = new Set(baseline);
    for (const commit of context.firstParentCommitOrder) {
      const current = new Set(await idsAt(commit));
      const additions = [...current].filter((entry) => !previous.has(entry));
      commitDeltas.push({ commit, additions });
      previous = current;
    }
    return additionsAuthorizedByLandedMerges(commitDeltas, additionsByMerge, eligibleMerges).filter(
      (entry) => landed.has(entry),
    );
  }
  return authorizedEntriesForPulls(pulls, context, landed, additionsByPull);
}

async function main() {
  const [outputPath] = process.argv.slice(2);
  if (!outputPath)
    throw new Error("Usage: node scripts/lint-deps-history-authorization.mjs <output-json>");
  const current = parseArray(JSON.parse(await readFile(allowlistPath, "utf8")), allowlistPath);
  const context = {
    eventName: process.env.EVENT_NAME,
    repository: process.env.REPOSITORY,
    baseRef: process.env.PR_BASE_REF,
    pullNumber: Number(process.env.PR_NUMBER),
    pullHeadSha: process.env.PR_HEAD_SHA,
    pullHeadRepo: process.env.PR_HEAD_REPO,
    refName: process.env.GITHUB_REF_NAME,
    pushBefore: process.env.PUSH_BEFORE ?? "",
    pushSha: process.env.PUSH_AFTER,
    dispatchSha: process.env.DISPATCH_SHA ?? "",
    firstParentCommits: new Set(),
    firstParentCommitOrder: [],
  };
  const comparisonSha = comparisonForEvent(context, {
    fetch: (ref) => {
      try {
        run("git", ["fetch", "origin", ref]);
      } catch {
        /* comparison will be unusable */
      }
    },
    mergeBase: (left, right) => {
      try {
        return run("git", ["merge-base", left, right]);
      } catch {
        return "";
      }
    },
    exists: (sha) => {
      try {
        run("git", ["cat-file", "-e", `${sha}^{commit}`]);
        return true;
      } catch {
        return false;
      }
    },
  });
  if (
    comparisonSha &&
    context.eventName === "push" &&
    context.refName === "master" &&
    !/^0+$/.test(context.pushBefore)
  ) {
    context.firstParentCommitOrder = run("git", [
      "rev-list",
      "--first-parent",
      "--reverse",
      `${context.pushBefore}..${context.pushSha}`,
    ])
      .split("\n")
      .filter(Boolean);
    context.firstParentCommits = new Set(context.firstParentCommitOrder);
  }
  const authorized = await collectAuthorizedAdditions(context, comparisonSha, current);
  await writeFile(outputPath, `${JSON.stringify({ comparisonSha, authorized }, null, 2)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
