import type { Move } from "chessops";
import { INITIAL_FEN } from "chessops/fen";
import { positionFromFen } from "@/domain/chess";
import type { TreeNode, TreeState } from "./types";

export function defaultTree(fen?: string): TreeState {
    const [position] = positionFromFen(fen ?? INITIAL_FEN);

    return {
        dirty: false,
        position: [],
        root: {
            fen: fen?.trim() ?? INITIAL_FEN,
            move: null,
            san: null,
            children: [],
            score: null,
            depth: null,
            halfMoves: position?.turn === "black" ? 1 : 0,
            shapes: [],
            annotations: [],
            comment: "",
        },
        headers: {
            id: 0,
            fen: fen ?? INITIAL_FEN,
            black: "",
            white: "",
            result: "*",
            event: "",
            site: "",
        },
        report: { inProgress: false },
    };
}

/** Resolves a tree path, falling back to the last valid ancestor for stale positions. */
export function getNodeAtPath(node: TreeNode, path: number[]): TreeNode {
    let currentNode = node;
    for (const index of path) {
        if (!currentNode.children || index >= currentNode.children.length) return currentNode;
        currentNode = currentNode.children[index];
    }
    return currentNode;
}

export function createNode({
    fen,
    move,
    san,
    halfMoves,
    clock,
}: {
    move: Move;
    san: string;
    fen: string;
    halfMoves: number;
    clock?: number;
}): TreeNode {
    return {
        fen,
        move,
        san,
        children: [],
        score: null,
        depth: null,
        halfMoves,
        shapes: [],
        annotations: [],
        comment: "",
        clock: clock !== undefined ? clock / 1000 : undefined,
    };
}
