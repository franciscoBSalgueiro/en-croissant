import { parseFen } from "chessops/fen";
import type { Puzzle } from "@/utils/puzzles";

export type RatingRange = [number, number];

export const PROGRESSIVE_STEP_LOW = 50;
export const PROGRESSIVE_STEP_HIGH = 100;

/** Next unfinished puzzle after the current one, wrapping to the start, or -1. */
export function findNextIncompleteIndex(
    puzzles: Puzzle[],
    currentPuzzle: number,
    force: boolean,
): number {
    if (force) return -1;

    const after = puzzles.findIndex((p, i) => i > currentPuzzle && p.completion === "incomplete");
    if (after !== -1) return after;

    return puzzles.findIndex((p, i) => i < currentPuzzle && p.completion === "incomplete");
}

/** Rating window for the next puzzle, widening upward when progressive mode is on. */
export function nextRatingRange(
    current: RatingRange,
    progressive: boolean,
    puzzleRating: number | undefined,
): RatingRange {
    if (!progressive || !puzzleRating) return current;
    return [puzzleRating + PROGRESSIVE_STEP_LOW, puzzleRating + PROGRESSIVE_STEP_HIGH];
}

/** Board orientation for analysing a puzzle: the side that has to move is shown at the bottom. */
export function puzzleOrientation(puzzle: Puzzle): "white" | "black" {
    return parseFen(puzzle.fen).unwrap().turn === "white" ? "black" : "white";
}

export function toSessionPuzzle<T extends Omit<Puzzle, "moves" | "completion"> & { moves: string }>(
    raw: T,
): Puzzle {
    return { ...raw, moves: raw.moves.split(" "), completion: "incomplete" };
}
