import type { DrawShape } from "@lichess-org/chessground/draw";
import { isNormal, makeSquare, parseUci } from "chessops";

export const arrowColors = [
    { strong: "blue", pale: "paleBlue" },
    { strong: "green", pale: "paleGreen" },
    { strong: "red", pale: "paleRed" },
    { strong: "yellow", pale: "yellow" }, // there's no paleYellow in chessground
];

type EngineLine = { pv: string[]; winChance: number };

function lineWidth(winChanceDrop: number) {
    if (winChanceDrop < 2.5) return 11;
    if (winChanceDrop < 5) return 7.5;
    return 4;
}

function appendLine(
    shapes: DrawShape[],
    pv: string[],
    count: number,
    style: Pick<DrawShape, "brush" | "modifiers">,
) {
    const plies = pv.filter((_, index) => index % 2 === 0).slice(0, count);
    let previousDestination: DrawShape["dest"];
    for (const uci of plies) {
        const move = parseUci(uci);
        if (!move || !isNormal(move)) break;
        const orig = makeSquare(move.from);
        const dest = makeSquare(move.to);
        if (previousDestination && orig !== previousDestination) break;
        if (shapes.some((shape) => shape.orig === orig && shape.dest === dest)) break;
        shapes.push({ orig, dest, ...style });
        previousDestination = dest;
    }
}

function appendEngineLines(
    shapes: DrawShape[],
    lines: EngineLine[],
    colors: (typeof arrowColors)[number],
    consecutive: boolean,
) {
    for (const [index, { pv, winChance }] of lines.entries()) {
        const isBest = index === 0;
        appendLine(shapes, pv, isBest && consecutive ? 3 : 1, {
            brush: isBest ? colors.strong : colors.pale,
            modifiers: { lineWidth: lineWidth(lines[0].winChance - winChance) },
        });
    }
}

export function buildEvalArrows(
    arrows: Map<number, EngineLine[]>,
    consecutive: boolean,
): DrawShape[] {
    const shapes: DrawShape[] = [];
    const entries = Array.from(arrows.entries()).sort(([a], [b]) => a - b);
    for (const [index, lines] of entries) {
        const colors = arrowColors[index];
        if (colors) appendEngineLines(shapes, lines, colors, consecutive);
    }
    return shapes;
}
