import { describe, expect, it } from "vitest";
import type { RecentFileInput, RecentFileRecord } from "../RecentFilesPort";
import { recordRecentFile } from "../recordRecentFile";

const makeFile = (index: number, overrides: Partial<RecentFileRecord> = {}): RecentFileRecord => ({
    name: `Game ${index}`,
    path: `/games/${index}.pgn`,
    type: "game",
    lastOpened: index,
    ...overrides,
});

describe("recordRecentFile", () => {
    it("puts the opened file first, refreshes matching paths, and preserves the stored record shape", () => {
        const current = [makeFile(1), makeFile(2), makeFile(3)];
        const input: RecentFileInput = {
            name: "Updated name",
            path: "/games/2.pgn",
            type: "repertoire",
        };

        expect(recordRecentFile(current, input, 99)).toEqual([
            { ...input, lastOpened: 99 },
            current[0],
            current[2],
        ]);
        expect(current).toEqual([makeFile(1), makeFile(2), makeFile(3)]);
    });

    it("caps the list at ten entries", () => {
        const current = Array.from({ length: 10 }, (_, index) => makeFile(index));
        const result = recordRecentFile(
            current,
            {
                name: "New",
                path: "/games/new.pgn",
                type: "other",
            },
            42,
        );

        expect(result).toHaveLength(10);
        expect(result[0]).toEqual({
            name: "New",
            path: "/games/new.pgn",
            type: "other",
            lastOpened: 42,
        });
        expect(result.at(-1)).toEqual(current[8]);
    });
});
