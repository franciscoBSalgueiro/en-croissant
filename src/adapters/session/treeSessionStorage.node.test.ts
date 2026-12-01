// @vitest-environment node

import { expect, test } from "vitest";

test("can import the tree session adapter before a browser window exists", async () => {
    expect(typeof window).toBe("undefined");
    const adapter = await import("./treeSessionStorage");
    expect(adapter.treeSessionStorage.getItem).toBeTypeOf("function");
});
