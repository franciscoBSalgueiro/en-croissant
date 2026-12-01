import type { DrawShape } from "@lichess-org/chessground/draw";
import { describe, expect, it } from "vitest";
import type { BoardShape } from "@/domain/tree";
import shapeFixture from "./fixtures/legacy-shape-a0.json";
import { toBoardShape, toChessgroundShape } from "./shapes";

describe("Chessground shape adapter", () => {
    it("round-trips the legacy a0 shape and every optional field", () => {
        const chessgroundShape = shapeFixture as DrawShape;
        const boardShape: BoardShape = toBoardShape(chessgroundShape);

        expect(boardShape).toEqual(shapeFixture);
        expect(toChessgroundShape(boardShape)).toEqual(shapeFixture);
        expect(boardShape.orig).toBe("a0");
        expect(boardShape).not.toBe(chessgroundShape);
        expect(boardShape.modifiers).not.toBe(chessgroundShape.modifiers);
        expect(boardShape.piece).not.toBe(chessgroundShape.piece);
        expect(boardShape.customSvg).not.toBe(chessgroundShape.customSvg);
        expect(boardShape.label).not.toBe(chessgroundShape.label);
    });

    it("preserves shapes with only required coordinates", () => {
        const shape: BoardShape = { orig: "h8" };
        expect(toBoardShape(toChessgroundShape(shape))).toEqual(shape);
    });
});
