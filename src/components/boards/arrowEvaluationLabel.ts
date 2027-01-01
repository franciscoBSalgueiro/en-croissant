import type { Color, SquareName } from "chessops";
import { parseSquare, squareFile, squareRank } from "chessops";
import type { ScoreValue } from "@/bindings";
import { formatScore } from "@/utils/score";
import classes from "./ArrowEvaluationLabel.module.css";

export type ArrowEvaluationColor = "blue" | "green" | "red" | "yellow";
export type ArrowEvaluationSize = "small" | "medium" | "large";
export type ArrowEvaluationEmphasis = "primary" | "secondary";

const LABEL_SPECS: Record<
    ArrowEvaluationSize,
    {
        fontSize: number;
        maxWidth: number;
    }
> = {
    small: { fontSize: 13, maxWidth: 42 },
    medium: { fontSize: 15, maxWidth: 46 },
    large: { fontSize: 17, maxWidth: 51 },
};

// Distance from the tip to the centroid of the triangle produced by
// LABELLED_ARROW_BRUSH = 13: (2 / 3) * (3 * 13 / 64 * 100).
const ARROWHEAD_INSET = 40.625;
const ESTIMATED_CHARACTER_WIDTH = 0.6;

/**
 * Returns a point just inside the arrowhead in Chessground SVG units. One
 * square is 100 x 100 units, and Chessground's custom-SVG origin is the
 * top-left corner of the origin square (so square centers are offset by 50).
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
    const dx = (squareFile(to) - squareFile(from)) * fileDirection;
    const dy = (squareRank(to) - squareRank(from)) * rankDirection;
    const length = Math.hypot(dx, dy);
    if (length === 0) return { x: 0, y: 0 };

    const x = dx * 100 - (dx / length) * ARROWHEAD_INSET;
    const y = dy * 100 - (dy / length) * ARROWHEAD_INSET;

    // Avoid negative zero in the generated SVG transform.
    return {
        x: Math.round((x + 50) * 1000) / 1000 || 0,
        y: Math.round((y + 50) * 1000) / 1000 || 0,
    };
}

export function renderArrowEvaluationSvg({
    orig,
    dest,
    score,
    color,
    orientation,
    size,
    emphasis = "primary",
}: {
    orig: SquareName;
    dest: SquareName;
    score: ScoreValue;
    color: ArrowEvaluationColor;
    orientation: Color;
    size: ArrowEvaluationSize;
    emphasis?: ArrowEvaluationEmphasis;
}): string {
    const { x, y } = getArrowEvaluationAnchor(orig, dest, orientation);
    const text = formatScore(score);
    const spec = LABEL_SPECS[size];
    const fontSize =
        Math.round(
            Math.min(spec.fontSize, spec.maxWidth / (text.length * ESTIMATED_CHARACTER_WIDTH)) *
                100,
        ) / 100;
    const outlineWidth = Math.round(fontSize * 0.16 * 100) / 100;
    const baseline = Math.round(fontSize * 0.35 * 100) / 100;

    return `<g class="${classes.arrowEvaluationLabel}" data-color="${color}" data-emphasis="${emphasis}" transform="translate(${x} ${y})"><text x="0" y="${baseline}" text-anchor="middle" font-size="${fontSize}" font-weight="800" paint-order="stroke fill" stroke="#ffffff" stroke-width="${outlineWidth}" stroke-linejoin="round">${text}</text></g>`;
}
