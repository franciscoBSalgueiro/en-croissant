import { makeUci, parseUci } from "chessops";
import type { TreeStore } from "@/state/store/tree";

type Tree = ReturnType<TreeStore["getState"]>;
type BackendMove = { uci: string; clock: bigint | null };

export function mainlineMoves(root: Tree["root"]): string[] {
    const moves: string[] = [];
    let node = root;
    while (node.children.length > 0) {
        node = node.children[0];
        if (node.move) moves.push(makeUci(node.move));
    }
    return moves;
}

export function appendBackendMoves(appendMove: Tree["appendMove"], moves: BackendMove[]) {
    for (const { uci, clock } of moves) {
        const parsed = parseUci(uci);
        if (parsed)
            appendMove({ payload: parsed, clock: clock === null ? undefined : Number(clock) });
    }
}

export function syncGameMoves(store: TreeStore, moves: BackendMove[]) {
    const { root, setFen, appendMove } = store.getState();
    const existing = mainlineMoves(root);
    if (existing.some((uci, index) => moves[index]?.uci !== uci)) {
        setFen(root.fen);
        appendBackendMoves(appendMove, moves);
    } else {
        appendBackendMoves(appendMove, moves.slice(existing.length));
    }
}
