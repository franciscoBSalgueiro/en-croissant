import { createStore } from "jotai/vanilla";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RecentFileRecord } from "@/application/recent-files/RecentFilesPort";
import { addRecentFileAtom, recentFilesAtom } from "../recentFiles";

const legacyRecord: RecentFileRecord = {
    name: "Opening game",
    path: "/games/opening.pgn",
    type: "game",
    lastOpened: 1730000000000,
};

afterEach(() => {
    localStorage.clear();
    vi.useRealTimers();
});

describe("recent-file session adapter", () => {
    it("reads the existing recent-files storage key and record shape", () => {
        localStorage.setItem("recent-files", JSON.stringify([legacyRecord]));
        const store = createStore();
        const unsubscribe = store.sub(recentFilesAtom, () => {});

        expect(store.get(recentFilesAtom)).toEqual([legacyRecord]);

        unsubscribe();
    });

    it("writes the same unwrapped array format under recent-files", () => {
        const store = createStore();
        store.set(recentFilesAtom, [legacyRecord]);
        vi.useFakeTimers();
        vi.setSystemTime(99);
        store.set(addRecentFileAtom, {
            name: "New game",
            path: "/games/new.pgn",
            type: "repertoire",
        });

        const expected: RecentFileRecord[] = [
            { name: "New game", path: "/games/new.pgn", type: "repertoire", lastOpened: 99 },
            legacyRecord,
        ];
        expect(store.get(recentFilesAtom)).toEqual(expected);
        expect(JSON.parse(localStorage.getItem("recent-files")!)).toEqual(expected);
    });
});
