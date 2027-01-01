import {
    attacks,
    type Chess,
    isNormal,
    makeSquare,
    makeUci,
    type NormalMove,
    parseUci,
    type Role,
    type Square,
    type SquareName,
    squareRank,
} from "chessops";
import { makeSan, parseSan } from "chessops/san";
import type { ScoreValue } from "@/bindings";
import type { Annotation } from "./annotation";
import { isBasicAnnotation } from "./annotation";
import { positionFromFen } from "./chessops";
import { grades, reviewGrade, type Grade } from "./review";
import {
    formatScore,
    getAccuracy,
    getCPLoss,
    getWinChance,
    normalizeScore,
    resolveMateScore,
} from "./score";
import type { TreeNode } from "./treeReducer";

export type ExplanationTone = "good" | "bad" | "warning" | "info";
export type ExplanationArrowRole = "played" | "best" | "threat";

export interface ExplanationArrow {
    orig: SquareName;
    dest: SquareName;
    role: ExplanationArrowRole;
    tone: ExplanationTone;
}

export interface ExplanationHighlight {
    square: SquareName;
    tone: ExplanationTone;
}

export interface ThreatAlert {
    san: string;
    uci: string;
    from: SquareName;
    to: SquareName;
    kind: "mate" | "capture" | "fork" | "promotion" | "discovered";
    victim?: Role;
    message: string;
    tone: ExplanationTone;
}

export interface ExplanationEvidence {
    version: 1;
    grade?: Grade;
    best?: string;
    loss?: number;
    accuracy?: number;
    before?: ScoreValue;
    after?: ScoreValue;
    line?: string[];
    depth?: number;
}

export interface MoveExplanation {
    evidence: ExplanationEvidence;
    grade?: Grade;
    title: string;
    played: string;
    best?: string;
    text: string;
    arrows: ExplanationArrow[];
    highlights: ExplanationHighlight[];
    threats: ThreatAlert[];
}

const PIECE_VALUES: Record<Role, number> = {
    pawn: 1,
    knight: 3,
    bishop: 3,
    rook: 5,
    queen: 9,
    king: 20,
};

const GRADE_MARKS: Partial<Record<Grade, Annotation>> = {
    brilliant: "!!",
    great: "!",
    interesting: "!?",
    inaccuracy: "?!",
    mistake: "?",
    blunder: "??",
};

const ERROR_GRADES: ReadonlySet<Grade> = new Set(["inaccuracy", "mistake", "blunder"]);

function isGrade(value: string): value is Grade {
    return value in grades;
}

function gradeTone(grade: Grade | undefined): ExplanationTone {
    if (grade === "blunder" || grade === "mistake") return "bad";
    if (grade === "inaccuracy") return "warning";
    if (grade === "best" || grade === "great" || grade === "brilliant") return "good";
    return "info";
}

function serializeScore(score: ScoreValue): string {
    return `${score.type}:${score.value}`;
}

function parseScore(value: string): ScoreValue | undefined {
    const [type, raw] = value.split(":");
    const number = Number(raw);
    if (!Number.isFinite(number)) return undefined;
    if (type === "cp" || type === "mate") return { type, value: Math.round(number) };
    return undefined;
}

export function buildExplanationEvidence(
    parent: TreeNode | undefined,
    node: TreeNode,
): ExplanationEvidence | undefined {
    if (!parent || !node.move) return undefined;
    const [parentPosition] = positionFromFen(parent.fen);
    if (!parentPosition) return undefined;

    const mark = node.generatedGrade ?? node.annotations.find(isBasicAnnotation);
    const grade = reviewGrade(mark, node.san, node.reviewBest);
    const before = parent.score?.value;
    const after = node.score?.value;
    let loss: number | undefined;
    let accuracy: number | undefined;

    if (before && after) {
        const resolvedBefore = resolveMateScore(before, parent.fen);
        const resolvedAfter = resolveMateScore(after, node.fen);
        loss = Math.round(getCPLoss(resolvedBefore, resolvedAfter, parentPosition.turn));
        accuracy =
            Math.round(getAccuracy(resolvedBefore, resolvedAfter, parentPosition.turn) * 100) / 100;
    }

    if (!grade && !node.reviewBest && !before && !after) return undefined;
    return {
        version: 1,
        ...(grade ? { grade } : {}),
        ...(node.reviewBest ? { best: node.reviewBest } : {}),
        ...(loss !== undefined ? { loss } : {}),
        ...(accuracy !== undefined ? { accuracy } : {}),
        ...(before ? { before } : {}),
        ...(after ? { after } : {}),
    };
}

export interface LiveEngineCandidate {
    score: ScoreValue;
    pv: string[];
}

function sanLine(pos: Chess, uciMoves: string[], limit = 6): string[] {
    const clone = pos.clone();
    const result: string[] = [];
    for (const uci of uciMoves.slice(0, limit)) {
        const move = parseUci(uci);
        if (!move || !isNormal(move)) break;
        try {
            result.push(makeSan(clone, move));
            clone.play(move);
        } catch {
            break;
        }
    }
    return result;
}

/**
 * Builds the same evidence shape from live engine lines, allowing coaching
 * before a full report has been generated.
 */
export function buildLiveExplanationEvidence(
    parent: TreeNode | undefined,
    node: TreeNode,
    parentBest?: LiveEngineCandidate,
    currentBest?: LiveEngineCandidate,
): ExplanationEvidence | undefined {
    if (!parent || !node.move || !isNormal(node.move)) return undefined;
    const [parentPosition] = positionFromFen(parent.fen);
    if (!parentPosition) return undefined;
    const before = parentBest?.score;
    const after = currentBest?.score ?? node.score?.value;
    if (!before && !after) return undefined;

    const playedUci = `${makeSquare(node.move.from)}${makeSquare(node.move.to)}${node.move.promotion ?? ""}`;
    const bestUci = parentBest?.pv[0];
    let grade: Grade | undefined = bestUci && bestUci === playedUci ? "best" : undefined;
    let loss: number | undefined;
    let accuracy: number | undefined;
    if (before && after) {
        const resolvedBefore = resolveMateScore(before, parent.fen);
        const resolvedAfter = resolveMateScore(after, node.fen);
        loss = Math.round(getCPLoss(resolvedBefore, resolvedAfter, parentPosition.turn));
        accuracy =
            Math.round(getAccuracy(resolvedBefore, resolvedAfter, parentPosition.turn) * 100) / 100;
        if (!grade) {
            if (loss >= 300) grade = "blunder";
            else if (loss >= 150) grade = "mistake";
            else if (loss >= 70) grade = "inaccuracy";
        }
    }

    let best: string | undefined;
    if (parentBest?.pv[0]) {
        const bestMove = parseUci(parentBest.pv[0]);
        if (bestMove && isNormal(bestMove)) {
            try {
                best = makeSan(parentPosition, bestMove);
            } catch {
                best = undefined;
            }
        }
    }
    const line = parentBest ? sanLine(parentPosition, parentBest.pv) : undefined;
    return {
        version: 1,
        ...(grade ? { grade } : {}),
        ...(best ? { best } : {}),
        ...(loss !== undefined ? { loss } : {}),
        ...(accuracy !== undefined ? { accuracy } : {}),
        ...(before ? { before } : {}),
        ...(after ? { after } : {}),
        ...(line?.length ? { line } : {}),
    };
}

export function serializeExplanationEvidence(evidence: ExplanationEvidence): string {
    const parts = [`[%ec_v ${evidence.version}]`];
    if (evidence.grade) parts.push(`[%ec_grade ${evidence.grade}]`);
    if (evidence.best) parts.push(`[%ec_best ${encodeURIComponent(evidence.best)}]`);
    if (evidence.loss !== undefined) parts.push(`[%ec_loss ${evidence.loss}]`);
    if (evidence.accuracy !== undefined) parts.push(`[%ec_acc ${evidence.accuracy}]`);
    if (evidence.before) parts.push(`[%ec_before ${serializeScore(evidence.before)}]`);
    if (evidence.after) parts.push(`[%ec_after ${serializeScore(evidence.after)}]`);
    if (evidence.line?.length) {
        parts.push(`[%ec_line ${encodeURIComponent(evidence.line.join("|"))}]`);
    }
    if (evidence.depth !== undefined) parts.push(`[%ec_depth ${evidence.depth}]`);
    return parts.join(" ");
}

const EXPLANATION_DIRECTIVE = /\[%ec_(v|grade|best|loss|acc|before|after|line|depth)\s+([^\]]+)\]/g;

export function extractExplanationEvidence(comment: string): {
    evidence?: ExplanationEvidence;
    text: string;
} {
    let matched = false;
    const fields = new Map<string, string>();
    const text = comment
        .replace(EXPLANATION_DIRECTIVE, (_, key: string, value: string) => {
            matched = true;
            fields.set(key, value.trim());
            return " ";
        })
        .replace(/\s{2,}/g, " ")
        .trim();

    if (!matched || fields.get("v") !== "1") return { text };
    const rawGrade = fields.get("grade");
    const grade = rawGrade && isGrade(rawGrade) ? rawGrade : undefined;
    let best: string | undefined;
    if (fields.has("best")) {
        try {
            best = decodeURIComponent(fields.get("best")!);
        } catch {
            best = undefined;
        }
    }
    const loss = fields.has("loss") ? Number(fields.get("loss")) : undefined;
    const accuracy = fields.has("acc") ? Number(fields.get("acc")) : undefined;
    const before = fields.has("before") ? parseScore(fields.get("before")!) : undefined;
    const after = fields.has("after") ? parseScore(fields.get("after")!) : undefined;
    let line: string[] | undefined;
    if (fields.has("line")) {
        try {
            line = decodeURIComponent(fields.get("line")!).split("|").filter(Boolean);
        } catch {
            line = undefined;
        }
    }
    const depth = fields.has("depth") ? Number(fields.get("depth")) : undefined;

    const evidence: ExplanationEvidence = {
        version: 1,
        ...(grade ? { grade } : {}),
        ...(best ? { best } : {}),
        ...(loss !== undefined && Number.isFinite(loss) ? { loss } : {}),
        ...(accuracy !== undefined && Number.isFinite(accuracy) ? { accuracy } : {}),
        ...(before ? { before } : {}),
        ...(after ? { after } : {}),
        ...(line?.length ? { line } : {}),
        ...(depth !== undefined && Number.isFinite(depth) ? { depth: Math.round(depth) } : {}),
    };
    if (
        !grade &&
        !best &&
        loss === undefined &&
        accuracy === undefined &&
        !before &&
        !after &&
        !line?.length &&
        depth === undefined
    ) {
        return { text };
    }
    return { evidence, text };
}

export function applyExplanationEvidence(node: TreeNode, evidence: ExplanationEvidence) {
    node.explanation = evidence;
    if (evidence.best) node.reviewBest = evidence.best;
    const mark = evidence.grade ? GRADE_MARKS[evidence.grade] : undefined;
    if (mark && isBasicAnnotation(mark)) {
        if (!node.annotations.some(isBasicAnnotation)) node.annotations.push(mark);
        node.generatedGrade = mark;
    }
}

function attackersOf(pos: Chess, square: Square, color: "white" | "black") {
    const result: Square[] = [];
    for (const from of color === "white" ? pos.board.white : pos.board.black) {
        const piece = pos.board.get(from);
        if (piece && attacks(piece, from, pos.board.occupied).has(square)) result.push(from);
    }
    return result;
}

function legalNormalMoves(pos: Chess): NormalMove[] {
    const moves: NormalMove[] = [];
    for (const [from, dests] of pos.allDests()) {
        const piece = pos.board.get(from);
        for (const to of dests) {
            if (piece?.role === "pawn" && (squareRank(to) === 0 || squareRank(to) === 7)) {
                for (const promotion of ["queen", "knight", "rook", "bishop"] as const) {
                    moves.push({ from, to, promotion });
                }
            } else {
                moves.push({ from, to });
            }
        }
    }
    return moves;
}

function attackedValuableSquares(pos: Chess, attackerColor: "white" | "black", exclude?: Square) {
    const result = new Map<Square, Square>();
    const ownPieces = attackerColor === "white" ? pos.board.white : pos.board.black;
    const enemyPieces = attackerColor === "white" ? pos.board.black : pos.board.white;
    for (const from of ownPieces) {
        if (from === exclude) continue;
        const piece = pos.board.get(from);
        if (!piece) continue;
        for (const target of attacks(piece, from, pos.board.occupied).intersect(enemyPieces)) {
            const victim = pos.board.get(target);
            if (victim && PIECE_VALUES[victim.role] >= 5 && !result.has(target)) {
                result.set(target, from);
            }
        }
    }
    return result;
}

/**
 * Finds immediate tactical threats for the side to move: checkmate, beneficial
 * captures, queen promotions, forks and discovered attacks on major pieces.
 */
export function findThreats(pos: Chess): ThreatAlert[] {
    if (pos.isEnd()) return [];
    const side = pos.turn === "white" ? "White" : "Black";
    const threats: (ThreatAlert & { priority: number })[] = [];
    const beforeDiscovered = new Set(attackedValuableSquares(pos, pos.turn).keys());

    for (const move of legalNormalMoves(pos)) {
        const next = pos.clone();
        next.play(move);
        const from = makeSquare(move.from);
        const to = makeSquare(move.to);
        const san = makeSan(pos, move);
        if (next.isCheckmate()) {
            threats.push({
                san,
                uci: makeUci(move),
                from,
                to,
                kind: "mate",
                message: `${side} threatens checkmate with ${san}.`,
                tone: "bad",
                priority: 10000,
            });
            continue;
        }

        const victim = pos.board.get(move.to);
        const attacker = pos.board.get(move.from);
        if (!attacker) continue;
        if (victim) {
            // Chessops encodes castling as the king moving onto its own rook.
            // That is not a capture, so only enemy pieces can be threatened.
            if (victim.color === attacker.color || victim.role === "king") continue;
            const defenderCount = attackersOf(
                next,
                move.to,
                attacker.color === "white" ? "black" : "white",
            ).length;
            const materialGain = PIECE_VALUES[victim.role] - PIECE_VALUES[attacker.role];
            if (defenderCount > 0 && materialGain <= 0) continue;
            const priority = 100 + PIECE_VALUES[victim.role] * 10 - PIECE_VALUES[attacker.role];
            const freePiece = defenderCount === 0;
            threats.push({
                san,
                uci: makeUci(move),
                from,
                to,
                kind: "capture",
                victim: victim.role,
                message: freePiece
                    ? `${side} can capture the undefended ${victim.role} on ${to} with ${san}.`
                    : `${side} can win material with ${san}, capturing the ${victim.role} on ${to}.`,
                tone: "warning",
                priority,
            });
            continue;
        }

        if (move.promotion) {
            if (move.promotion !== "queen") continue;
            threats.push({
                san,
                uci: makeUci(move),
                from,
                to,
                kind: "promotion",
                message: `${side} threatens to promote the pawn on ${to} with ${san}.`,
                tone: "warning",
                priority: 250,
            });
            continue;
        }

        const enemy = pos.turn === "white" ? next.board.black : next.board.white;
        const forkTargets: { square: SquareName; role: Role }[] = [];
        for (const target of attacks(attacker, move.to, next.board.occupied).intersect(enemy)) {
            const piece = next.board.get(target);
            if (piece && PIECE_VALUES[piece.role] >= 3) {
                forkTargets.push({ square: makeSquare(target), role: piece.role });
            }
        }
        if (forkTargets.length >= 2) {
            const movedPiece = next.board.get(move.to);
            const enemyColor = attacker.color === "white" ? "black" : "white";
            const capturers = attackersOf(next, move.to, enemyColor)
                .map((square) => next.board.get(square))
                .filter((piece) => piece !== undefined);
            const defended = attackersOf(next, move.to, attacker.color).length > 0;
            const unsound =
                movedPiece !== undefined &&
                capturers.some(
                    (capturer) => PIECE_VALUES[capturer.role] < PIECE_VALUES[movedPiece.role],
                );
            const hanging = capturers.length > 0 && !defended;
            if (unsound || hanging) continue;
            threats.push({
                san,
                uci: makeUci(move),
                from,
                to: forkTargets[0].square,
                kind: "fork",
                victim: forkTargets[0].role,
                message: `${side} has a fork with ${san}, attacking the ${forkTargets
                    .map((target) => `${target.role} on ${target.square}`)
                    .join(" and the ")}.`,
                tone: "warning",
                priority:
                    300 +
                    forkTargets.reduce((total, target) => total + PIECE_VALUES[target.role] * 5, 0),
            });
            continue;
        }

        const afterDiscovered = attackedValuableSquares(next, pos.turn, move.to);
        for (const [target, discoveredBy] of afterDiscovered) {
            if (beforeDiscovered.has(target)) continue;
            const piece = next.board.get(target);
            if (!piece) continue;
            threats.push({
                san,
                uci: makeUci(move),
                from: makeSquare(discoveredBy),
                to: makeSquare(target),
                kind: "discovered",
                victim: piece.role,
                message: `${side} can uncover an attack on the ${piece.role} on ${makeSquare(target)} with ${san}.`,
                tone: "warning",
                priority: 200 + PIECE_VALUES[piece.role] * 10,
            });
            break;
        }
    }

    return threats
        .sort((a, b) => b.priority - a.priority)
        .filter(
            (threat, index, list) => list.findIndex((item) => item.san === threat.san) === index,
        )
        .slice(0, 3)
        .map(({ priority: _priority, ...threat }) => threat);
}

export function findThreatsForFen(fen: string): ThreatAlert[] {
    const [pos] = positionFromFen(fen);
    return pos ? findThreats(pos) : [];
}

/**
 * When multiple engine lines are available, only keep suggested threats that
 * appear in those lines and stay close to the engine's preferred evaluation.
 * With only a single PV line (or no engine), the static tactical checks remain
 * the fallback because the engine has not evaluated the alternative moves.
 */
export function validateThreatsWithEngine(
    fen: string,
    threats: ThreatAlert[],
    candidates: LiveEngineCandidate[],
): ThreatAlert[] {
    if (candidates.length < 2) return threats;
    const [pos] = positionFromFen(fen);
    if (!pos || !candidates[0]) return threats;
    const bestWinChance = getWinChance(normalizeScore(candidates[0].score, pos.turn));
    const maxLoss = 5;
    return threats.filter((threat) => {
        const line = candidates.find((candidate) => candidate.pv[0] === threat.uci);
        if (!line) return false;
        const moveWinChance = getWinChance(normalizeScore(line.score, pos.turn));
        return bestWinChance - moveWinChance <= maxLoss;
    });
}

function arrowFromSan(pos: Chess, san: string): { orig: SquareName; dest: SquareName } | undefined {
    const move = parseSan(pos, san);
    if (!move || !isNormal(move)) return undefined;
    return { orig: makeSquare(move.from), dest: makeSquare(move.to) };
}

function addSentence(parts: string[], sentence: string) {
    if (!parts.includes(sentence)) parts.push(sentence);
}

export function buildMoveExplanation(
    parent: TreeNode | undefined,
    node: TreeNode,
    providedEvidence?: ExplanationEvidence,
): MoveExplanation | null {
    if (!parent || !node.move || !isNormal(node.move)) return null;
    const evidence = providedEvidence ?? node.explanation ?? buildExplanationEvidence(parent, node);
    if (!evidence) return null;
    const [parentPosition] = positionFromFen(parent.fen);
    const [currentPosition] = positionFromFen(node.fen);
    if (!parentPosition || !currentPosition) return null;

    const grade = evidence.grade;
    const title = grade ? grades[grade].name : "Move review";
    const played = node.san ?? makeSan(parentPosition, node.move);
    const best = evidence.best;
    const mover = parentPosition.turn === "white" ? "White" : "Black";
    const opponent = mover === "White" ? "Black" : "White";
    const parts: string[] = [];
    const arrows: ExplanationArrow[] = [];
    const highlights: ExplanationHighlight[] = [];
    const playedTone = gradeTone(grade);
    const playedFrom = makeSquare(node.move.from);
    const playedTo = makeSquare(node.move.to);
    arrows.push({ orig: playedFrom, dest: playedTo, role: "played", tone: playedTone });
    highlights.push({ square: playedTo, tone: playedTone });

    if (grade) {
        const label = title.toLowerCase();
        addSentence(
            parts,
            ERROR_GRADES.has(grade)
                ? `${played} is classified as ${label === "inaccuracy" ? "an" : "a"} ${label}.`
                : `${played} was ${label === "interesting" ? "an" : "a"} ${label} move.`,
        );
    } else {
        addSentence(parts, `Reviewing ${played}.`);
    }

    if (best) {
        addSentence(
            parts,
            best === played
                ? `${played} matches the engine's first choice.`
                : `The engine preferred ${best}.`,
        );
    }

    if (evidence.loss !== undefined) {
        if (evidence.loss >= 100) {
            addSentence(
                parts,
                `The engine estimates a loss of about ${(evidence.loss / 100).toFixed(1)} pawns.`,
            );
        } else if (evidence.loss > 0) {
            addSentence(
                parts,
                `The engine estimates a loss of ${evidence.loss} centipawns (${(evidence.loss / 100).toFixed(2)} pawns).`,
            );
        }
    }
    if (evidence.before && evidence.after) {
        addSentence(
            parts,
            `Evaluation: ${formatScore(evidence.before)} to ${formatScore(evidence.after)}.`,
        );
    }
    if (evidence.accuracy !== undefined) {
        addSentence(parts, `Move accuracy: ${evidence.accuracy.toFixed(1)}%.`);
    }
    if (evidence.line?.length) {
        addSentence(
            parts,
            `Engine continuation${evidence.depth !== undefined ? ` (depth ${evidence.depth})` : ""}: ${evidence.line
                .slice(0, 6)
                .join(" ")}.`,
        );
    }

    const captured = parentPosition.board.get(node.move.to);
    if (captured) addSentence(parts, `The move captures the ${captured.role} on ${playedTo}.`);
    if (currentPosition.isCheckmate()) {
        addSentence(parts, "It delivers checkmate.");
    } else if (currentPosition.isCheck()) {
        addSentence(parts, "It gives check.");
    }

    if (best && best !== played) {
        const bestMove = parseSan(parentPosition.clone(), best);
        if (bestMove && isNormal(bestMove)) {
            const afterBest = parentPosition.clone();
            afterBest.play(bestMove);
            if (afterBest.isCheckmate()) {
                addSentence(parts, `The preferred ${best} would have delivered checkmate.`);
            } else if (parentPosition.board.get(bestMove.to)) {
                addSentence(
                    parts,
                    `The preferred ${best} captures the ${parentPosition.board.get(bestMove.to)!.role} on ${makeSquare(bestMove.to)}.`,
                );
            } else if (afterBest.isCheck()) {
                addSentence(parts, `The preferred ${best} would have given check.`);
            }
            const bestArrow = arrowFromSan(parentPosition, best);
            if (bestArrow) {
                arrows.push({ ...bestArrow, role: "best", tone: "good" });
                highlights.push({ square: bestArrow.dest, tone: "good" });
            }
        }
    }

    const threats = findThreats(currentPosition);
    for (const threat of threats) {
        addSentence(parts, threat.message);
        arrows.push({
            orig: threat.from,
            dest: threat.to,
            role: "threat",
            tone: threat.tone,
        });
        highlights.push({ square: threat.to, tone: threat.tone });
    }
    if (grade && ERROR_GRADES.has(grade) && threats.length === 0) {
        addSentence(
            parts,
            `No immediate mate or material threat was detected for ${opponent} by the local checks; the engine's preferred move is stronger according to its evaluation.`,
        );
    }

    return {
        evidence,
        grade,
        title,
        played,
        best,
        text: parts.join(" "),
        arrows: arrows.filter(
            (arrow, index, list) =>
                list.findIndex((item) => item.orig === arrow.orig && item.dest === arrow.dest) ===
                index,
        ),
        highlights: highlights.filter(
            (highlight, index, list) =>
                list.findIndex((item) => item.square === highlight.square) === index,
        ),
        threats,
    };
}
