import { describe, expect, it } from "vitest";
import { findUnauthorizedAdditions } from "./lint-deps-history.mjs";

describe("dependency history allowlist comparison", () => {
  it("rejects additions while allowing removals and retained entries", () => {
    expect(findUnauthorizedAdditions(["old", "retained"], ["retained", "new"])).toEqual(["new"]);
  });

  it("accepts only explicitly authorized additions", () => {
    expect(
      findUnauthorizedAdditions(["old"], ["old", "restored", "unrelated"], ["restored"]),
    ).toEqual(["unrelated"]);
  });

  it("deduplicates duplicate allowlist entries before reporting", () => {
    expect(findUnauthorizedAdditions([], ["new", "new"])).toEqual(["new"]);
  });
});
