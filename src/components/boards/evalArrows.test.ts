import { describe, expect, it } from "vitest";
import { buildEvalArrows } from "./evalArrows";

describe("buildEvalArrows", () => {
    it("keeps engine priority, brush widths, and unique arrows", () => {
        const engines = new Map([
            [4, [{ pv: ["a2a3"], winChance: 50 }]],
            [1, [{ pv: ["e2e4"], winChance: 50 }]],
            [
                0,
                [
                    { pv: ["e2e4"], winChance: 52 },
                    { pv: ["d2d4"], winChance: 48 },
                    { pv: ["c2c4"], winChance: 46 },
                ],
            ],
        ]);
        expect(buildEvalArrows(engines, false)).toEqual([
            { orig: "e2", dest: "e4", brush: "blue", modifiers: { lineWidth: 11 } },
            { orig: "d2", dest: "d4", brush: "paleBlue", modifiers: { lineWidth: 7.5 } },
            { orig: "c2", dest: "c4", brush: "paleBlue", modifiers: { lineWidth: 4 } },
        ]);
    });

    it("follows at most three moves of the same piece on the best line", () => {
        const engines = new Map([
            [
                0,
                [
                    { pv: ["e2e4", "a7a6", "e4e5", "a6a5", "e5e6", "h7h6", "e6e7"], winChance: 52 },
                    { pv: ["d2d4", "b7b6", "d4d5"], winChance: 50 },
                ],
            ],
        ]);
        expect(buildEvalArrows(engines, true).map(({ orig, dest }) => `${orig}${dest}`)).toEqual([
            "e2e4",
            "e4e5",
            "e5e6",
            "d2d4",
        ]);
        expect(buildEvalArrows(engines, false)).toHaveLength(2);
        engines.get(0)![0].pv[2] = "d2d4";
        expect(buildEvalArrows(engines, true)).toHaveLength(2);
    });
});
