import { describe, expect, test } from "vitest";
import { createTreeStore } from "./tree";

describe("appendMoves", () => {
    test("appends a sequence of UCI moves in a single update", () => {
        const store = createTreeStore();
        let updates = 0;
        const unsubscribe = store.subscribe(() => {
            updates += 1;
        });

        store.getState().appendMoves([
            { uci: "e2e4", clock: 178000 },
            { uci: "e7e5", clock: 178000 },
            { uci: "g1f3", clock: 177000 },
        ]);

        const state = store.getState();
        expect(updates).toBe(1);
        expect(state.position).toEqual([0, 0, 0]);
        expect(state.root.children[0]?.san).toBe("e4");
        expect(state.root.children[0]?.children[0]?.san).toBe("e5");
        expect(state.root.children[0]?.children[0]?.children[0]?.san).toBe("Nf3");
        expect(state.root.children[0]?.clock).toBe(178);
        unsubscribe();
    });

    test("appends only new suffix moves without duplicating the mainline", () => {
        const store = createTreeStore();
        store.getState().appendMoves([{ uci: "e2e4" }, { uci: "e7e5" }]);

        store.getState().appendMoves([{ uci: "c2c4" }]);

        const root = store.getState().root;
        expect(root.children).toHaveLength(1);
        expect(root.children[0].children).toHaveLength(1);
        expect(root.children[0].children[0].san).toBe("e5");
        expect(root.children[0].children[0].children[0].san).toBe("c4");
    });
});
