import type { DrawShape } from "@lichess-org/chessground/draw";
import { isNormal, type Move, parseUci } from "chessops";
import { INITIAL_FEN, makeFen } from "chessops/fen";
import { makeSan, parseSan } from "chessops/san";
import { type Draft, produce } from "immer";
import { createStore, type StateCreator } from "zustand";
import { persist } from "zustand/middleware";
import type { BestMoves, Outcome, Score } from "@/bindings";
import { createDebouncedSessionStorage } from "./debouncedStorage";
import { ANNOTATION_INFO, type Annotation } from "@/utils/annotation";
import { getPGN } from "@/utils/chess";
import { formatMoveSan, parseMoveNotation, playMove, positionFromFen } from "@/utils/chessops";
import { isPrefix } from "@/utils/misc";
import { getAnnotation } from "@/utils/score";
import { playSound } from "@/utils/sound";
import {
    createNode,
    defaultTree,
    type GameHeaders,
    getNodeAtPath,
    type TreeNode,
    type TreeState,
    treeIteratorMainLine,
} from "@/utils/treeReducer";

export interface TreeStoreState extends TreeState {
    currentNode: () => TreeNode;
    getNode: (path: number[]) => TreeNode | null;

    goToNext: () => void;
    goToPrevious: () => void;
    goToStart: () => void;
    goToEnd: () => void;
    goToMove: (move: number[]) => void;
    goToBranchStart: () => void;
    goToBranchEnd: () => void;
    nextBranch: () => void;
    previousBranch: () => void;
    nextBranching: () => void;
    previousBranching: () => void;

    goToAnnotation: (annotation: Annotation, color: "white" | "black") => void;

    makeMove: (args: {
        payload: string | Move;
        allowIllegal?: boolean;
        forceIllegal?: boolean;
        changePosition?: boolean;
        mainline?: boolean;
        clock?: number;
        changeHeaders?: boolean;
    }) => void;

    appendMove: (args: { payload: Move; clock?: number }) => void;

    makeMoves: (args: {
        payload: string[];
        allowIllegal?: boolean;
        mainline?: boolean;
        changeHeaders?: boolean;
    }) => void;
    deleteMove: (path?: number[]) => void;
    promoteVariation: (path: number[]) => void;
    promoteToMainline: (path: number[]) => void;
    copyPgn: () => void;
    copyVariationPgn: (path: number[]) => void;

    setStart: (start: number[]) => void;

    setAnnotation: (payload: Annotation) => void;
    setComment: (payload: string) => void;
    setHeaders: (payload: GameHeaders) => void;
    setResult: (payload: Outcome) => void;
    setShapes: (shapes: DrawShape[]) => void;
    setScore: (score: Score) => void;

    clearShapes: () => void;

    setFen: (fen: string) => void;

    addAnalysis: (
        analysis: {
            best: BestMoves[];
            novelty: boolean;
            is_sacrifice: boolean;
        }[],
        options?: { showVariations: boolean },
    ) => void;

    setReportInProgress: (value: boolean) => void;

    practicePath: number[] | null;
    setPracticePath: (path: number[] | null) => void;

    setState: (state: TreeState) => void;
    reset: () => void;
    save: () => void;
}

export type TreeStore = ReturnType<typeof createTreeStore>;

export const createTreeStore = (id?: string, initialTree?: TreeState) => {
    const stateCreator: StateCreator<TreeStoreState> = (set, get) => ({
        ...(initialTree ?? defaultTree()),

        currentNode: () => getNodeAtPath(get().root, get().position),
        getNode: (path: number[]) => getNodeAtPath(get().root, path),

        practicePath: null,
        setPracticePath: (path) => set({ practicePath: path }),

        setState: (state) => {
            set(() => state);
        },

        reset: () =>
            set(() => {
                return defaultTree();
            }),

        save: () => {
            set((state) => ({
                ...state,
                dirty: false,
            }));
        },

        setFen: (fen) =>
            set(
                produce((state) => {
                    state.dirty = true;
                    state.root = defaultTree(fen).root;
                    state.position = [];
                }),
            ),

        goToNext: () =>
            set((state) => {
                const { practicePath } = state;

                // In practice mode, block navigation past the drill position
                if (practicePath && state.position.length >= practicePath.length) {
                    return state;
                }

                // In practice mode, follow the drill path; otherwise take first child
                const childIndex = practicePath ? practicePath[state.position.length] : 0;

                const node = getNodeAtPath(state.root, state.position);
                if (!node || !node.children[childIndex]?.move) return state;
                const san = node.children[childIndex].san;
                if (!san) return state;
                playSound(san.includes("x"), san.includes("+"));
                return {
                    ...state,
                    position: [...state.position, childIndex],
                };
            }),
        goToPrevious: () =>
            set((state) => ({
                ...state,
                position: state.position.slice(0, -1),
            })),

        goToAnnotation: (annotation, color) =>
            set(
                produce((state) => {
                    const colorN = color === "white" ? 1 : 0;

                    let p: number[] = [...state.position];
                    let node = getNodeAtPath(state.root, p);
                    let wrapped = state.position.length === 0;
                    while (true) {
                        if (node.children.length === 0) {
                            if (wrapped) {
                                return;
                            }
                            wrapped = true;
                            p = [];
                            node = state.root;
                        } else {
                            p.push(0);
                            node = node.children[0];
                        }

                        if (
                            p.length > 0 &&
                            node.annotations.includes(annotation) &&
                            node.halfMoves % 2 === colorN
                        ) {
                            break;
                        }
                    }

                    state.position = p;
                }),
            ),

        makeMove: ({
            payload,
            allowIllegal = false,
            forceIllegal = false,
            changePosition,
            mainline,
            clock,
            changeHeaders = true,
        }) => {
            set(
                produce((state) => {
                    if (typeof payload === "string") {
                        const node = getNodeAtPath(state.root, state.position);
                        if (!node) return;
                        const [pos] = positionFromFen(node.fen);
                        if (!pos) return;
                        const move = parseMoveNotation(pos, payload);
                        if (!move) return;
                        payload = move;
                    }
                    makeMove({
                        state,
                        move: payload,
                        allowIllegal,
                        forceIllegal,
                        last: false,
                        changePosition,
                        changeHeaders,
                        mainline,
                        clock,
                    });
                }),
            );
        },

        appendMove: ({ payload, clock }) =>
            set(
                produce((state) => {
                    makeMove({ state, move: payload, last: true, clock });
                }),
            ),

        makeMoves: ({ payload, allowIllegal = false, mainline, changeHeaders = true }) =>
            set(
                produce((state) => {
                    state.dirty = true;
                    const node = getNodeAtPath(state.root, state.position);
                    const [pos] = positionFromFen(node.fen);
                    if (!pos) return;
                    for (const [i, move] of payload.entries()) {
                        const m = parseMoveNotation(pos, move);
                        if (!m) return;
                        if (!playMove(pos, m, allowIllegal)) return;
                        makeMove({
                            state,
                            move: m,
                            allowIllegal,
                            last: false,
                            mainline,
                            sound: i === payload.length - 1,
                            changeHeaders,
                        });
                    }
                }),
            ),
        goToEnd: () =>
            set(
                produce((state) => {
                    const endPosition: number[] = [];
                    let currentNode = state.root;
                    while (currentNode.children.length > 0) {
                        endPosition.push(0);
                        currentNode = currentNode.children[0];
                    }
                    state.position = endPosition;
                }),
            ),
        goToStart: () =>
            set((state) => ({
                ...state,
                position: state.headers.start || [],
            })),
        goToMove: (move) =>
            set((state) => ({
                ...state,
                position: move,
            })),
        goToBranchStart: () => {
            set(
                produce((state) => {
                    if (
                        state.position.length > 0 &&
                        state.position[state.position.length - 1] !== 0
                    ) {
                        state.position = state.position.slice(0, -1);
                    }

                    while (
                        state.position.length > 0 &&
                        state.position[state.position.length - 1] === 0
                    ) {
                        state.position = state.position.slice(0, -1);
                    }
                }),
            );
        },

        goToBranchEnd: () => {
            set(
                produce((state) => {
                    let currentNode = getNodeAtPath(state.root, state.position);
                    while (currentNode.children.length > 0) {
                        state.position.push(0);
                        currentNode = currentNode.children[0];
                    }
                }),
            );
        },

        nextBranch: () =>
            set(
                produce((state) => {
                    if (state.position.length === 0) return;

                    let parent = getNodeAtPath(state.root, state.position.slice(0, -1));
                    let branchIndex = state.position[state.position.length - 1];
                    const node = parent.children[branchIndex];
                    if (!node) return;

                    // Makes the navigation more fluid and compatible with next/previous branching
                    if (node.children.length >= 2 && parent.children.length <= 1) {
                        state.position.push(0);
                        parent = node;
                        branchIndex = 0;
                    }

                    state.position = [
                        ...state.position.slice(0, -1),
                        (branchIndex + 1) % parent.children.length,
                    ];
                }),
            ),
        previousBranch: () =>
            set(
                produce((state) => {
                    if (state.position.length === 0) return;

                    let parent = getNodeAtPath(state.root, state.position.slice(0, -1));
                    let branchIndex = state.position[state.position.length - 1];
                    const node = parent.children[branchIndex];
                    if (!node) return;

                    // Makes the navigation more fluid and compatible with next/previous branching
                    if (node.children.length >= 2 && parent.children.length <= 1) {
                        state.position.push(0);
                        parent = node;
                        branchIndex = 0;
                    }

                    state.position = [
                        ...state.position.slice(0, -1),
                        (branchIndex + parent.children.length - 1) % parent.children.length,
                    ];
                }),
            ),

        nextBranching: () =>
            set(
                produce((state) => {
                    let node = getNodeAtPath(state.root, state.position);
                    let branchCount = node.children.length;

                    if (branchCount === 0) return;

                    do {
                        state.position.push(0);
                        node = node.children[0];
                        branchCount = node.children.length;
                    } while (branchCount === 1);
                }),
            ),

        previousBranching: () =>
            set(
                produce((state) => {
                    let node = getNodeAtPath(state.root, state.position);
                    let branchCount = node.children.length;

                    if (state.position.length === 0) return;

                    do {
                        state.position = state.position.slice(0, -1);
                        node = getNodeAtPath(state.root, state.position);
                        branchCount = node.children.length;
                    } while (branchCount === 1 && state.position.length > 0);
                }),
            ),

        deleteMove: (path) =>
            set(
                produce((state) => {
                    state.dirty = true;
                    deleteMove(state, path ?? state.position);
                }),
            ),
        promoteVariation: (path) =>
            set(
                produce((state) => {
                    state.dirty = true;
                    promoteVariation(state, path);
                }),
            ),
        promoteToMainline: (path) =>
            set(
                produce((state) => {
                    state.dirty = true;
                    let p = path;
                    while (p.some((v) => v !== 0)) {
                        promoteVariation(state, p);
                        p = state.position;
                    }
                }),
            ),
        copyVariationPgn: (path) => {
            const { root } = get();
            const pgn = getPGN(root, {
                headers: null,
                comments: false,
                extraMarkups: false,
                glyphs: true,
                variations: false,
                path,
            });
            navigator.clipboard.writeText(pgn);
        },
        copyPgn: () => {
            const { root, headers } = get();
            const pgn = getPGN(root, {
                headers,
                comments: true,
                extraMarkups: true,
                glyphs: true,
                variations: true,
            });
            navigator.clipboard.writeText(pgn);
        },
        setStart: (start) =>
            set(
                produce((state) => {
                    state.dirty = true;
                    state.headers.start = start;
                }),
            ),
        setAnnotation: (payload) =>
            set(
                produce((state) => {
                    state.dirty = true;
                    const node = getNodeAtPath(state.root, state.position);
                    if (node) {
                        if (node.annotations.includes(payload)) {
                            node.annotations = node.annotations.filter((a) => a !== payload);
                        } else {
                            const newAnnotations = node.annotations.filter(
                                (a) =>
                                    !ANNOTATION_INFO[a].group ||
                                    ANNOTATION_INFO[a].group !== ANNOTATION_INFO[payload].group,
                            );
                            node.annotations = [...newAnnotations, payload].sort((a, b) =>
                                ANNOTATION_INFO[a].nag > ANNOTATION_INFO[b].nag ? 1 : -1,
                            );
                        }
                    }
                }),
            ),
        setComment: (payload) =>
            set(
                produce((state) => {
                    state.dirty = true;
                    const node = getNodeAtPath(state.root, state.position);
                    if (node) {
                        node.comment = payload;
                    }
                }),
            ),
        setHeaders: (headers) =>
            set(
                produce((state) => {
                    state.dirty = true;
                    state.headers = headers;
                    if (headers.fen && headers.fen !== state.root.fen) {
                        state.root = defaultTree(headers.fen).root;
                        state.position = [];
                    }
                }),
            ),
        setResult: (result) =>
            set(
                produce((state) => {
                    state.dirty = true;
                    state.headers.result = result;
                }),
            ),
        setShapes: (shapes) =>
            set(
                produce((state) => {
                    state.dirty = true;
                    setShapes(state, shapes);
                }),
            ),
        setScore: (score) =>
            set(
                produce((state) => {
                    state.dirty = true;
                    const node = getNodeAtPath(state.root, state.position);
                    if (node) {
                        node.score = score;
                    }
                }),
            ),
        addAnalysis: (analysis, options) =>
            set(
                produce((state) => {
                    state.dirty = true;
                    addAnalysis(state, analysis, options);
                }),
            ),

        setReportInProgress: (value: boolean) => {
            set(
                produce((state: Draft<TreeStoreState>) => {
                    state.report.inProgress = value;
                }),
            );
        },

        clearShapes: () =>
            set(
                produce((state) => {
                    const node = getNodeAtPath(state.root, state.position);
                    if (node && node.shapes.length > 0) {
                        state.dirty = true;
                        node.shapes = [];
                    }
                }),
            ),
    });

    if (id) {
        return createStore<TreeStoreState>()(
            persist(stateCreator, {
                name: id,
                storage: createDebouncedSessionStorage<TreeStoreState>(),
            }),
        );
    }

    return createStore<TreeStoreState>()(stateCreator);
};

function makeMove({
    state,
    move,
    allowIllegal,
    forceIllegal,
    last,
    changePosition = true,
    changeHeaders = true,
    mainline = false,
    clock,
    sound = true,
}: {
    state: TreeState;
    move: Move;
    allowIllegal?: boolean;
    forceIllegal?: boolean;
    last: boolean;
    changePosition?: boolean;
    changeHeaders?: boolean;
    mainline?: boolean;
    clock?: number;
    sound?: boolean;
}) {
    const mainLine = Array.from(treeIteratorMainLine(state.root));
    const position = last ? mainLine[mainLine.length - 1].position : state.position;
    const moveNode = getNodeAtPath(state.root, position);
    if (!moveNode) return;
    const [pos] = positionFromFen(moveNode.fen);
    if (!pos) return;
    const legal = !forceIllegal && pos.isLegal(move);
    const san = formatMoveSan(pos, move, allowIllegal, forceIllegal);
    if (san === "--") return; // invalid move
    if (!playMove(pos, move, allowIllegal, forceIllegal)) return;
    if (sound) {
        playSound(san.includes("x"), san.includes("+"));
    }
    if (legal && changeHeaders && pos.isEnd()) {
        if (pos.isCheckmate()) {
            state.headers.result = pos.turn === "white" ? "0-1" : "1-0";
        }
        if (pos.isStalemate() || pos.isInsufficientMaterial()) {
            state.headers.result = "1/2-1/2";
        }
    }

    const newFen = makeFen(pos.toSetup());

    if (
        legal &&
        ((changeHeaders && isThreeFoldRepetition(state, newFen, position)) || is50MoveRule(newFen))
    ) {
        state.headers.result = "1/2-1/2";
    }

    const i = moveNode.children.findIndex((n) => n.san === san && sameMove(n.move, move));
    if (i !== -1) {
        if (changePosition) {
            if (state.position === position) {
                state.position.push(i);
            } else {
                state.position = [...position, i];
            }
        }
    } else {
        state.dirty = true;
        const newMoveNode = createNode({
            fen: newFen,
            move,
            san,
            illegalMove: !legal,
            halfMoves: moveNode.halfMoves + 1,
            clock,
        });
        if (mainline) {
            moveNode.children.unshift(newMoveNode);
        } else {
            moveNode.children.push(newMoveNode);
        }
        if (changePosition) {
            if (state.position === position) {
                if (mainline) {
                    state.position.push(0);
                } else {
                    state.position.push(moveNode.children.length - 1);
                }
            } else {
                state.position = [...position, moveNode.children.length - 1];
            }
        }
    }
}

function sameMove(left: Move | null, right: Move): boolean {
    if (!left) return false;
    if ("from" in left && "from" in right) {
        return (
            left.from === right.from && left.to === right.to && left.promotion === right.promotion
        );
    }
    if ("role" in left && "role" in right) {
        return left.role === right.role && left.to === right.to;
    }
    return false;
}

function getBoardState(fen: string): string {
    return fen.split(" ").slice(0, 4).join(" ");
}

function isThreeFoldRepetition(
    state: TreeState,
    fen: string,
    position: number[] = state.position,
): boolean {
    const targetState = getBoardState(fen);
    let matchCount = 0;

    if (getBoardState(state.root.fen) === targetState) {
        matchCount++;
    }

    let node = state.root;
    for (const i of position) {
        node = node.children[i];
        if (!node) break;
        if (getBoardState(node.fen) === targetState) {
            matchCount++;
            if (matchCount >= 2) return true;
        }
    }

    return false;
}

function is50MoveRule(fen: string) {
    const halfmoveClock = Number.parseInt(fen.trim().split(/\s+/)[4], 10);
    return halfmoveClock >= 100;
}

function deleteMove(state: TreeState, path: number[]) {
    const node = getNodeAtPath(state.root, path);
    if (!node) return;
    const parent = getNodeAtPath(state.root, path.slice(0, -1));
    if (!parent) return;
    const index = parent.children.findIndex((n) => n === node);
    parent.children.splice(index, 1);
    if (isPrefix(path, state.position)) {
        state.position = path.slice(0, -1);
    } else if (isPrefix(path.slice(0, -1), state.position)) {
        if (state.position[path.length - 1] > index) {
            state.position[path.length - 1] -= 1;
        }
    }
    if (state.headers.start && isPrefix(path, state.headers.start)) {
        state.headers.start = undefined;
    } else if (
        state.headers.start &&
        isPrefix(path.slice(0, -1), state.headers.start) &&
        state.headers.start[path.length - 1] > index
    ) {
        state.headers.start[path.length - 1] -= 1;
    }
}

function promoteVariation(state: TreeState, path: number[]) {
    // get last element different from 0
    const i = path.findLastIndex((v) => v !== 0);
    if (i === -1) return state;

    const v = path[i];
    const promotablePath = path.slice(0, i);
    const node = getNodeAtPath(state.root, promotablePath);
    if (!node) return state;
    node.children.unshift(node.children.splice(v, 1)[0]);
    state.position = path;
    state.position[i] = 0;
}

function setShapes(state: TreeState, shapes: DrawShape[]) {
    const node = getNodeAtPath(state.root, state.position);
    if (!node) return state;

    const [shape] = shapes;
    if (shape) {
        const index = node.shapes.findIndex((s) => s.orig === shape.orig && s.dest === shape.dest);

        if (index !== -1) {
            node.shapes.splice(index, 1);
        } else {
            node.shapes.push(shape);
        }
    } else {
        node.shapes = [];
    }

    return state;
}

function addAnalysis(
    state: TreeState,
    analysis: {
        best: BestMoves[];
        novelty: boolean;
        is_sacrifice: boolean;
    }[],
    options?: { showVariations: boolean },
) {
    let cur = state.root;
    let i = 0;
    let parent: TreeNode | undefined;

    while (cur !== undefined && i < analysis.length) {
        const [pos] = positionFromFen(cur.fen);
        if (pos && !pos.isEnd() && analysis[i].best.length > 0) {
            cur.score = analysis[i].best[0].score;
            let prevScore: Score | null = null;
            let prevprevScore: Score | null = null;
            let prevMoves: BestMoves[] = [];
            if (i > 0) {
                prevScore = analysis[i - 1].best[0]?.score ?? null;
                prevMoves = analysis[i - 1].best;
            }
            if (i > 1) {
                prevprevScore = analysis[i - 2].best[0]?.score ?? null;
            }
            const curScore = analysis[i].best[0].score;
            const color = cur.halfMoves % 2 === 1 ? "white" : "black";
            const annotation = getAnnotation(
                prevprevScore?.value || null,
                prevScore?.value || null,
                curScore.value,
                color,
                prevMoves,
                analysis[i].is_sacrifice,
                cur.san || "",
            );
            if (annotation) {
                cur.annotations = [...cur.annotations, annotation];

                if (
                    options?.showVariations &&
                    (annotation === "??" || annotation === "?" || annotation === "?!") &&
                    parent &&
                    i > 0 &&
                    analysis[i - 1].best.length > 0
                ) {
                    const bestMoveUci = analysis[i - 1].best[0].uciMoves[0];
                    const [parentPos] = positionFromFen(parent.fen);
                    if (parentPos && bestMoveUci) {
                        const bestMove = parseUci(bestMoveUci);
                        if (bestMove) {
                            const existingChild = parent.children.find(
                                (c) =>
                                    c.move &&
                                    isNormal(c.move) &&
                                    isNormal(bestMove) &&
                                    c.move.from === bestMove.from &&
                                    c.move.to === bestMove.to &&
                                    c.move.promotion === bestMove.promotion,
                            );

                            if (!existingChild) {
                                const san = makeSan(parentPos, bestMove);
                                parentPos.play(bestMove);
                                const newFen = makeFen(parentPos.toSetup());
                                const variationNode = createNode({
                                    fen: newFen,
                                    move: bestMove,
                                    san,
                                    halfMoves: parent.halfMoves + 1,
                                });

                                let currentVarNode = variationNode;
                                const currentVarPos = parentPos;

                                const pv = analysis[i - 1].best[0].uciMoves;
                                if (pv.length > 1) {
                                    for (let j = 1; j < Math.min(pv.length, 10); j++) {
                                        const nextMoveUci = pv[j];
                                        const nextMove = parseUci(nextMoveUci);
                                        if (nextMove) {
                                            const nextSan = makeSan(currentVarPos, nextMove);
                                            currentVarPos.play(nextMove);
                                            const nextFen = makeFen(currentVarPos.toSetup());
                                            const nextNode = createNode({
                                                fen: nextFen,
                                                move: nextMove,
                                                san: nextSan,
                                                halfMoves: currentVarNode.halfMoves + 1,
                                            });
                                            currentVarNode.children.push(nextNode);
                                            currentVarNode = nextNode;
                                        }
                                    }
                                }

                                parent.children.push(variationNode);
                            }
                        }
                    }
                }
            }
            if (analysis[i].novelty) {
                cur.annotations = [...cur.annotations, "N"];
            }
            cur.annotations = [...new Set(cur.annotations)];
            cur.annotations.sort((a, b) =>
                ANNOTATION_INFO[a].nag > ANNOTATION_INFO[b].nag ? 1 : -1,
            );
        }
        parent = cur;
        cur = cur.children[0];
        i++;
    }
}
