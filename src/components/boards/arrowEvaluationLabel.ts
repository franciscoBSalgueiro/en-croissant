import type { Color, SquareName } from "chessops";
import { parseSquare, squareFile, squareRank } from "chessops";
import type { ScoreValue } from "@/bindings";
import { formatScore } from "@/utils/score";
import classes from "./ArrowEvaluationLabel.module.css";

export type ArrowEvaluationColor = "blue" | "green" | "red" | "yellow";
export type ArrowEvaluationSize = "small" | "medium" | "large";

const LABEL_SPECS: Record<
    ArrowEvaluationSize,
    {
        fontSize: number;
        height: number;
        characterWidth: number;
        horizontalPadding: number;
        minWidth: number;
        baseline: number;
        strokeWidth: number;
    }
> = {
    small: {
        fontSize: 20,
        height: 32,
        characterWidth: 12,
        horizontalPadding: 16,
        minWidth: 52,
        baseline: 7,
        strokeWidth: 2,
    },
    medium: {
        fontSize: 24,
        height: 38,
        characterWidth: 14,
        horizontalPadding: 18,
        minWidth: 60,
        baseline: 9,
        strokeWidth: 2.25,
    },
    large: {
        fontSize: 28,
        height: 44,
        characterWidth: 16,
        horizontalPadding: 20,
        minWidth: 64,
        baseline: 10,
        strokeWidth: 2.5,
    },
};

/**
 * Returns the arrow's midpoint in Chessground SVG units relative to its origin
 * square. One square is 100 x 100 units.
 */
export function getArrowEvaluationAnchor(
    orig: SquareName,
    dest: SquareName,
    orientation: Color,
): { x: number; y: number } {
    const from = parseSquare(orig);
    const to = parseSquare(dest);
    const fileDirection = orientation === "white" ? 1 : -1;
    const rankDirection = orientation === "white" ? -1 : 1;

    const x = (squareFile(to) - squareFile(from)) * fileDirection * 50;
    const y = (squareRank(to) - squareRank(from)) * rankDirection * 50;

    // Avoid negative zero in the generated SVG transform.
    return { x: x || 0, y: y || 0 };
}

export function renderArrowEvaluationSvg({
    orig,
    dest,
    score,
    color,
    orientation,
    size,
}: {
    orig: SquareName;
    dest: SquareName;
    score: ScoreValue;
    color: ArrowEvaluationColor;
    orientation: Color;
    size: ArrowEvaluationSize;
}): string {
    const { x, y } = getArrowEvaluationAnchor(orig, dest, orientation);
    const text = formatScore(score);
    const spec = LABEL_SPECS[size];
    const width = Math.max(
        spec.minWidth,
        Math.ceil(text.length * spec.characterWidth + spec.horizontalPadding),
    );

    return [
        `<g class="${classes.arrowEvaluationLabel}" data-color="${color}" transform="translate(${x} ${y})">`,
        `<rect x="${-width / 2}" y="${-spec.height / 2}" width="${width}" height="${spec.height}" rx="${spec.height / 2}" stroke-width="${spec.strokeWidth}" />`,
        `<text x="0" y="${spec.baseline}" text-anchor="middle" font-size="${spec.fontSize}">${text}</text>`,
        "</g>",
    ].join("");
}
