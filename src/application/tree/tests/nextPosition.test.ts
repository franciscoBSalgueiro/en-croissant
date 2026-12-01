import type { Move } from "chessops";
import { describe, expect, it } from "vitest";
import type { TreeNode } from "@/domain/tree";
import { nextPosition } from "../nextPosition";

function node(children: TreeNode[] = [], san: string | null = null, hasMove = false): TreeNode {
    return {
        fen: "",
        move: hasMove ? ({} as Move) : null,
        san,
        children,
        score: null,
        depth: null,
        halfMoves: 0,
        shapes: [],
        annotations: [],
        comment: "",
    };
}

describe("nextPosition", () => {
    it("follows the first child outside practice and returns capture/check sound cues", () => {
        const root = node([node([], "Rxe8+", true)]);
        expect(nextPosition({ root, position: [], practicePath: null })).toEqual({
            position: [0],
            sound: { capture: true, check: true },
        });
    });

    it("follows the selected drill branch and stops at the practice boundary", () => {
        const root = node([node([], "e4", true), node([], "d4", true)]);
        expect(nextPosition({ root, position: [], practicePath: [1] })).toEqual({
            position: [1],
            sound: { capture: false, check: false },
        });
        const position = [1];
        expect(nextPosition({ root, position, practicePath: [1] })).toEqual({ position });
    });

    it("does not advance when the selected child is absent or not a complete move node", () => {
        const root = node([node([], null, true)]);
        expect(nextPosition({ root, position: [], practicePath: null })).toEqual({ position: [] });
        expect(nextPosition({ root, position: [4], practicePath: null })).toEqual({
            position: [4],
        });
    });

    it("resolves stale persisted positions to the last valid ancestor", () => {
        const root = node([node([], "e4", true)]);
        expect(nextPosition({ root, position: [4], practicePath: null })).toEqual({
            position: [4, 0],
            sound: { capture: false, check: false },
        });
    });
});
