import { describe, expect, it } from "vitest";
import {
  additionsAuthorizedByLandedMerges,
  authorizedEntriesForPulls,
  collectAuthorizedAdditions,
  comparisonForEvent,
  pullMatchesEvent,
} from "./lint-deps-history-authorization.mjs";

const repo = "owner/project";
const restore = [{ name: "allowlist-restore" }];
const makePull = (number, overrides = {}) => ({
  number,
  labels: restore,
  merged: true,
  merge_commit_sha: `merge-${number}`,
  base: { ref: "master", sha: `base-${number}`, repo: { full_name: repo } },
  head: { ref: `feature-${number}`, sha: `head-${number}`, repo: { full_name: repo } },
  ...overrides,
});

describe("dependency history authorization", () => {
  it("authorizes only labeled merged PR additions landed in the first-parent range", () => {
    const context = {
      eventName: "push",
      refName: "master",
      repository: repo,
      firstParentCommits: new Set(["merge-1"]),
    };
    const pulls = [makePull(1), makePull(2)];
    const additions = new Map([
      [1, ["restored-edge"]],
      [2, ["unrelated-edge"]],
    ]);

    expect(
      authorizedEntriesForPulls(
        pulls,
        context,
        new Set(["restored-edge", "unrelated-edge"]),
        additions,
      ),
    ).toEqual(["restored-edge"]);
  });

  it("requires an exact same-repository head SHA and branch for a branch push", () => {
    const context = {
      eventName: "push",
      refName: "feature-1",
      repository: repo,
      pushSha: "head-1",
    };
    expect(pullMatchesEvent(makePull(1), context)).toBe(true);
    expect(
      pullMatchesEvent(makePull(1, { base: { ...makePull(1).base, ref: "stack-base" } }), context),
    ).toBe(true);
    expect(
      pullMatchesEvent(makePull(1, { head: { ...makePull(1).head, sha: "older-head" } }), context),
    ).toBe(false);
    expect(
      pullMatchesEvent(
        makePull(1, { head: { ...makePull(1).head, repo: { full_name: "fork/project" } } }),
        context,
      ),
    ).toBe(false);
  });

  it("does not authorize an unlabeled PR or a PR on the wrong base repository", () => {
    const context = {
      eventName: "pull_request",
      repository: repo,
      baseRef: "master",
      pullHeadSha: "head-1",
      pullHeadRepo: repo,
    };
    expect(pullMatchesEvent(makePull(1, { labels: [] }), context)).toBe(false);
    expect(
      pullMatchesEvent(
        makePull(1, { base: { ...makePull(1).base, repo: { full_name: "other/project" } } }),
        context,
      ),
    ).toBe(false);
  });

  it("does not authorize manual runs or unusable comparison SHAs", async () => {
    expect(
      await collectAuthorizedAdditions({ eventName: "workflow_dispatch" }, "abc", ["new-edge"]),
    ).toEqual([]);
    expect(
      await collectAuthorizedAdditions({ eventName: "push" }, "000000000000", ["new-edge"]),
    ).toEqual([]);
  });

  it("derives only usable comparison SHAs and skips missing or zero SHAs", () => {
    expect(comparisonForEvent({ eventName: "workflow_dispatch", dispatchSha: "manual-sha" })).toBe(
      "manual-sha",
    );
    expect(comparisonForEvent({ eventName: "workflow_dispatch", dispatchSha: "" })).toBe("");
    expect(comparisonForEvent({ eventName: "push", refName: "master", pushBefore: "0000" })).toBe(
      "",
    );
    expect(
      comparisonForEvent(
        { eventName: "push", refName: "feature", pushBefore: "x" },
        { fetch() {}, mergeBase: () => "merge-base", exists: () => false },
      ),
    ).toBe("");
  });

  it("rejects an entry restored by a direct commit after its labeled PR merge", () => {
    const additionsByMerge = new Map([["merge-1", new Set(["entry"])]]);
    expect(
      additionsAuthorizedByLandedMerges(
        [
          { commit: "merge-1", additions: ["entry"] },
          { commit: "direct-restore", additions: ["entry"] },
        ],
        additionsByMerge,
        new Set(["merge-1"]),
      ),
    ).toEqual([]);
  });
});
