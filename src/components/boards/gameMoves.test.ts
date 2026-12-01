import { describe, expect, it } from "vitest";
import { createTreeStore } from "@/state/store/tree";
import { mainlineMoves, syncGameMoves } from "./gameMoves";

const e4 = { uci: "e2e4", clock: BigInt(60_000) };
const e5 = { uci: "e7e5", clock: null };
const c5 = { uci: "c7c5", clock: null };

function moves(store: ReturnType<typeof createTreeStore>) {
    return mainlineMoves(store.getState().root);
}

describe("syncGameMoves", () => {
    it("appends only new moves and preserves existing annotations", () => {
        const store = createTreeStore();
        syncGameMoves(store, [e4]);
        store.getState().setComment("Opening move");
        syncGameMoves(store, [e4, e5]);

        expect(moves(store)).toEqual([e4.uci, e5.uci]);
        expect(store.getState().root.children[0].comment).toBe("Opening move");
        expect(store.getState().root.children[0].clock).toBe(60);
    });

    it("replays a changed mainline and truncates it after a takeback", () => {
        const store = createTreeStore();
        syncGameMoves(store, [e4, e5]);
        syncGameMoves(store, [e4, c5]);
        expect(moves(store)).toEqual([e4.uci, c5.uci]);
        syncGameMoves(store, [e4]);
        expect(moves(store)).toEqual([e4.uci]);
    });
});
