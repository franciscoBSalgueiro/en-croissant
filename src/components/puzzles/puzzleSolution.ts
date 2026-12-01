import type { DrawShape } from "@lichess-org/chessground/draw";
import type { Key } from "@lichess-org/chessground/types";
import { isNormal, makeSquare, makeUci, parseUci, type Move } from "chessops";
import type { Puzzle } from "@/utils/puzzles";

export const SOLUTION_STEP_DELAY_MS = 500;
const HINT_BRUSH = "green";

type Square = Key;

export function isOnLastMove(puzzle: Puzzle | undefined, currentMove: Move | null | undefined): boolean {
    if (!currentMove) return true;

    const moves = puzzle?.moves;
    if (!moves) return true;

    const lastMoveIndex = moves.indexOf(makeUci(currentMove));
    return lastMoveIndex + 1 === moves.length;
}

export function getNextSolutionMove(
    puzzle: Puzzle | undefined,
    currentMove: Move | null | undefined,
): Move | null {
    if (!puzzle || !currentMove) return null;

    const indexOfNextMoveToPlay =
        puzzle.moves.indexOf(makeUci(currentMove)) + 1;
    const nextMoveUci = puzzle.moves[indexOfNextMoveToPlay];
    if (!nextMoveUci) return null;

    const nextMove = parseUci(nextMoveUci);
    if (!nextMove || !isNormal(nextMove)) return null;

    return nextMove;
}

/**
 * Progressive hint cycling for one solution move:
 * first click circles the origin square, second turns it into an arrow,
 * third removes every hint shape for that move.
 */
export function nextHintShapes(
    shapes: DrawShape[],
    from: Square,
    to: Square,
): DrawShape[] {
    const hasArrow = shapes.some((s) => s.orig === from && s.dest === to);
    if (hasArrow) {
        return shapes.filter((s) => !(s.orig === from && (!s.dest || s.dest === to)));
    }

    const hasCircle = shapes.some((s) => s.orig === from && !s.dest);
    if (hasCircle) {
        return [
            ...shapes.filter((s) => !(s.orig === from && !s.dest)),
            { orig: from, dest: to, brush: HINT_BRUSH },
        ];
    }

    return [...shapes, { orig: from, dest: to, brush: HINT_BRUSH }];
}

export function hintSquaresFor(
    puzzle: Puzzle | undefined,
    currentMove: Move | null | undefined,
): { from: Square; to: Square } | null {
    const nextMove = getNextSolutionMove(puzzle, currentMove);
    if (!nextMove || !isNormal(nextMove)) return null;
    return { from: makeSquare(nextMove.from), to: makeSquare(nextMove.to) };
}
