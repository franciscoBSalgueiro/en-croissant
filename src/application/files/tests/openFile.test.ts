import { describe, expect, it, vi } from "vitest";
import type { OpenFileDependencies } from "../openFile";
import { openFile } from "../openFile";

function dependencies(): OpenFileDependencies {
    return {
        files: {
            countGames: vi.fn().mockResolvedValue(0),
            readGames: vi.fn().mockResolvedValue([]),
            isTempPath: vi.fn().mockResolvedValue(false),
        },
        lexer: { lex: vi.fn().mockResolvedValue([]) },
        sessions: { seed: vi.fn(), load: vi.fn() },
        tabs: {
            publish: vi.fn(),
            activate: vi.fn(),
            selectPractice: vi.fn(),
        },
        recentFiles: { add: vi.fn().mockResolvedValue(undefined) },
        newId: vi.fn().mockReturnValue("tab-id"),
    };
}

describe("openFile legacy edge cases", () => {
    it("uses the path as the raw-file fallback when the selected game has no PGN", async () => {
        const deps = dependencies();
        const id = await openFile({ file: "/games/empty.pgn", gameNumber: 2 }, deps);

        expect(id).toBe("tab-id");
        expect(deps.files.readGames).toHaveBeenCalledWith("/games/empty.pgn", 2, 2);
        expect(deps.lexer.lex).toHaveBeenCalledExactlyOnceWith("");
        expect(deps.tabs.publish).toHaveBeenCalledWith(
            expect.objectContaining({ name: "/games/empty.pgn", value: id }),
        );
        expect(deps.recentFiles.add).toHaveBeenCalledWith({
            name: "/games/empty.pgn",
            path: "/games/empty.pgn",
            type: "game",
        });
    });

    it("uses Untitled for blank metadata names and passes the supplied PGN unchanged to the lexer", async () => {
        const deps = dependencies();
        const pgn = "  exact supplied PGN bytes  ";
        const file = {
            type: "file" as const,
            name: "",
            path: "/games/blank-name.pgn",
            numGames: 1,
            metadata: { type: "game" as const, tags: [] },
            lastModified: 1,
        };

        await openFile({ file, pgn }, deps);

        expect(deps.lexer.lex).toHaveBeenCalledExactlyOnceWith(pgn);
        expect(deps.tabs.publish).toHaveBeenCalledWith(
            expect.objectContaining({ name: "Untitled" }),
        );
        expect(deps.recentFiles.add).toHaveBeenCalledWith({
            name: "Untitled",
            path: file.path,
            type: "game",
        });
    });
});
