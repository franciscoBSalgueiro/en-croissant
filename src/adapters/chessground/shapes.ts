import type { DrawShape } from "@lichess-org/chessground/draw";
import type { BoardShape } from "@/domain/tree";

export function toBoardShape(shape: DrawShape): BoardShape {
    return {
        ...shape,
        ...(shape.modifiers && { modifiers: { ...shape.modifiers } }),
        ...(shape.piece && { piece: { ...shape.piece } }),
        ...(shape.customSvg && { customSvg: { ...shape.customSvg } }),
        ...(shape.label && { label: { ...shape.label } }),
    };
}

export function toChessgroundShape(shape: BoardShape): DrawShape {
    return {
        ...shape,
        ...(shape.modifiers && { modifiers: { ...shape.modifiers } }),
        ...(shape.piece && { piece: { ...shape.piece } }),
        ...(shape.customSvg && { customSvg: { ...shape.customSvg } }),
        ...(shape.label && { label: { ...shape.label } }),
    };
}

export const toBoardShapes = (shapes: DrawShape[]): BoardShape[] => shapes.map(toBoardShape);
export const toChessgroundShapes = (shapes: BoardShape[]): DrawShape[] =>
    shapes.map(toChessgroundShape);
