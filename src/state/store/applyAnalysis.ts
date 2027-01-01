import { isNormal, parseUci } from "chessops";
import { moveEquals } from "chessops/util";
import { makeFen } from "chessops/fen";
import { makeSan } from "chessops/san";
import type { MoveAnalysis } from "@/bindings";
import { ANNOTATION_INFO, isBasicAnnotation } from "@/utils/annotation";
import { positionFromFen } from "@/utils/chessops";
import { buildExplanationEvidence } from "@/utils/explanation";
import { getAnnotation } from "@/utils/score";
import { createNode, type TreeNode, type TreeState } from "@/utils/treeReducer";

type Analysis = readonly (MoveAnalysis | undefined)[];

export interface ReportOptions {
    reportId?: string;
    showVariations: boolean;
    mainlineFens?: string[];
    updatedIndex?: number;
    streamed?: Analysis;
}

export function applyAnalysis(state: TreeState, analysis: Analysis, options?: ReportOptions) {
    if (options?.reportId && options.reportId !== state.report.id) return;

    const start = options?.updatedIndex ?? 0;
    const end =
        options?.updatedIndex === undefined
            ? analysis.length
            : Math.min(analysis.length, start + 3);
    let node = state.root;
    let parent: TreeNode | undefined;
    for (let ply = 0; node && ply < end; ply++) {
        if (options?.mainlineFens && options.mainlineFens[ply] !== node.fen) break;
        const result = analysis[ply];
        const alreadyGraded = options?.streamed && hasGradingContext(options.streamed, ply);
        if (ply >= start && result?.best.length && (!alreadyGraded || result.novelty)) {
            const [position] = positionFromFen(node.fen);
            if (!position || position.isEnd()) break;
            state.dirty = true;
            node.score = result.best[0].score;

            if (!alreadyGraded && hasGradingContext(analysis, ply)) {
                gradeMove(state.report, node, parent, analysis, ply, options?.showVariations);
            }
            const evidence = buildExplanationEvidence(parent, node);
            if (evidence) {
                const preferredLine = parent ? analysis[ply - 1]?.best[0] : undefined;
                if (preferredLine) {
                    evidence.line = preferredLine.sanMoves.slice(0, 6);
                    evidence.depth = preferredLine.depth;
                }
                node.explanation = evidence;
            } else delete node.explanation;
            if (result.novelty && !state.report.manualNovelties?.[ply]) {
                node.annotations.push("N");
            }
            node.annotations = [...new Set(node.annotations)].sort(
                (a, b) => ANNOTATION_INFO[a].nag - ANNOTATION_INFO[b].nag,
            );
        }
        parent = node;
        node = node.children[0];
    }
}

function hasGradingContext(results: Analysis, ply: number) {
    return Boolean(results[ply] && (ply < 1 || results[ply - 1]) && (ply < 2 || results[ply - 2]));
}

function gradeMove(
    report: TreeState["report"],
    node: TreeNode,
    parent: TreeNode | undefined,
    analysis: Analysis,
    ply: number,
    showVariations = false,
) {
    const result = analysis[ply]!;
    const previousMoves = analysis[ply - 1]?.best ?? [];
    if (parent && previousMoves[0]?.sanMoves[0] && !report.manualGrades?.[ply]) {
        node.reviewBest = previousMoves[0].sanMoves[0];
    } else {
        delete node.reviewBest;
    }
    const grade = getAnnotation(
        analysis[ply - 2]?.best[0]?.score.value ?? null,
        previousMoves[0]?.score.value ?? null,
        result.best[0].score.value,
        node.halfMoves % 2 === 1 ? "white" : "black",
        previousMoves,
        result.is_sacrifice,
        node.san || "",
    );
    if (node.generatedGrade) {
        node.annotations = node.annotations.filter((a) => a !== node.generatedGrade);
        delete node.generatedGrade;
    }
    if (!grade) return;
    if (!report.manualGrades?.[ply] && !node.annotations.some(isBasicAnnotation)) {
        node.annotations.push(grade);
        node.generatedGrade = grade;
    }
    const mistake = grade === "??" || grade === "?" || grade === "?!";
    if (showVariations && mistake && parent && previousMoves.length) {
        addVariation(parent, previousMoves[0].uciMoves);
    }
}

function addVariation(parent: TreeNode, moves: string[]) {
    const [position] = positionFromFen(parent.fen);
    if (!position) return;

    let node = parent;
    for (const uci of moves.slice(0, 10)) {
        const move = parseUci(uci);
        if (!move) {
            if (node === parent) return;
            continue;
        }
        if (node === parent && isNormal(move)) {
            if (parent.children.some((child) => child.move && moveEquals(child.move, move))) return;
        }
        const san = makeSan(position, move);
        position.play(move);
        const child = createNode({
            fen: makeFen(position.toSetup()),
            move,
            san,
            halfMoves: node.halfMoves + 1,
        });
        node.children.push(child);
        node = child;
    }
}
