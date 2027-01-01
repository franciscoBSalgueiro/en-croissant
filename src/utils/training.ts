import { makeUci, parseUci, type NormalMove } from "chessops";
import { isBasicAnnotation } from "./annotation";
import { positionFromFen, parseSanOrUci } from "./chessops";
import { buildMoveExplanation, type ExplanationEvidence } from "./explanation";
import { reviewGrade, type Grade } from "./review";
import type { TreeNode } from "./treeReducer";

export interface MistakeExercise {
    position: number[];
    parentPosition: number[];
    parent: TreeNode;
    node: TreeNode;
    played: string;
    best?: string;
    bestUci?: string;
    grade: Grade;
    side: "white" | "black";
    prompt: string;
    explanation: string;
}

const TRAINABLE_GRADES = new Set<Grade>(["inaccuracy", "mistake", "blunder"]);
export type TrainingSide = "all" | "white" | "black";
export const MISTAKE_TRAINING_MOVE_EVENT = "mistake-training-move";

export interface MistakeTrainingMoveDetail {
    uci: string;
    san: string;
}

/** Collects the mainline mistakes that have enough evidence to quiz the user. */
export function collectMistakeExercises(
    root: TreeNode,
    sideFilter: TrainingSide = "all",
): MistakeExercise[] {
    const exercises: MistakeExercise[] = [];
    let parent = root;
    let node = root.children[0];
    let path = [0];
    while (node) {
        const evidence = node.explanation;
        const mark = node.generatedGrade ?? node.annotations.find(isBasicAnnotation);
        const grade = evidence?.grade ?? reviewGrade(mark, node.san, node.reviewBest);
        if (grade && TRAINABLE_GRADES.has(grade) && evidence?.best) {
            const [position] = positionFromFen(parent.fen);
            const bestMove = position ? parseSanOrUci(position, evidence.best) : null;
            if (position && bestMove) {
                const explanation = buildMoveExplanation(parent, node, evidence);
                if (explanation) {
                    exercises.push({
                        position: [...path],
                        parentPosition: path.slice(0, -1),
                        parent,
                        node,
                        played: node.san ?? "",
                        best: evidence.best,
                        bestUci: makeUci(bestMove),
                        grade,
                        side: position.turn,
                        prompt: `${Math.floor(parent.halfMoves / 2) + 1}${
                            parent.halfMoves % 2 === 0 ? "." : "..."
                        } ${position.turn === "white" ? "White" : "Black"} to play`,
                        explanation: explanation.text,
                    });
                }
            }
        }
        parent = node;
        node = node.children[0];
        path = [...path, 0];
    }
    return sideFilter === "all"
        ? exercises
        : exercises.filter((exercise) => exercise.side === sideFilter);
}

export function isCorrectTrainingAnswer(
    parentFen: string,
    answer: string,
    bestUci: string,
): boolean {
    const [position] = positionFromFen(parentFen);
    if (!position) return false;
    const move = parseSanOrUci(position, answer.trim());
    return Boolean(move && makeUci(move as NormalMove) === bestUci);
}

/** Used by tests and callers that need to validate stored evidence before training. */
export function usableTrainingEvidence(evidence?: ExplanationEvidence): boolean {
    return Boolean(
        evidence &&
        (evidence.grade === "inaccuracy" ||
            evidence.grade === "mistake" ||
            evidence.grade === "blunder") &&
        evidence.best,
    );
}

export function trainingUciFromSan(fen: string, san: string): string | undefined {
    const [position] = positionFromFen(fen);
    if (!position) return undefined;
    const move = parseSanOrUci(position, san);
    return move ? makeUci(move) : undefined;
}

export function trainingMoveFromUci(uci: string): NormalMove | undefined {
    const move = parseUci(uci);
    return move && "from" in move ? (move as NormalMove) : undefined;
}
