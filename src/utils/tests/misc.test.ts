import { expect, test } from "vitest";
import { isPrefix, movedIndex } from "../misc";

test("should return true if the first array is a prefix of the second array", () => {
    expect(isPrefix([1, 2], [1, 2, 3])).toBe(true);
    expect(isPrefix([], [1, 2, 3])).toBe(true);
    expect(isPrefix([0, 0], [1, 0])).toBe(false);
    expect(isPrefix([1, 2], [1, 2])).toBe(true);
});

test("movedIndex should follow an item moved down", () => {
    const moved = [0, 1, 2, 3, 4].map((index) => movedIndex(index, 1, 3));
    expect(moved).toEqual([0, 3, 1, 2, 4]);
});

test("movedIndex should follow an item moved up", () => {
    const moved = [0, 1, 2, 3, 4].map((index) => movedIndex(index, 3, 1));
    expect(moved).toEqual([0, 2, 3, 1, 4]);
});

test("movedIndex should not change anything when an item stays in place", () => {
    const moved = [0, 1, 2].map((index) => movedIndex(index, 1, 1));
    expect(moved).toEqual([0, 1, 2]);
});
