import { describe, expect, it, vi } from "vitest";
import { CommandError } from "@/application/errors";
import type { SaveFilePort, SaveFileStatePort } from "../saveFile";
import { getDefaultGameFilename, saveFile } from "../saveFile";
import type { FileMetadata } from "../types";
import type { GameHeaders } from "@/domain/tree";
import type { Tab } from "@/application/tabs/types";

const headers: GameHeaders = {
    id: 0,
    fen: "startpos",
    event: "Club Match",
    site: "",
    date: "2026.11.30",
    white: "Alice",
    black: "Bob",
    result: "*",
};
const fixedDate = new Date("2026-12-01T10:20:00.000Z");
const now = () => new Date(fixedDate);

function makeFile(path = "/docs/game.pgn", numGames = 5): FileMetadata {
    return {
        type: "file",
        name: path,
        path,
        numGames,
        metadata: { type: "game", tags: [] },
        lastModified: 1,
    };
}

function makeTab(gameOrigin: Tab["gameOrigin"]): Tab {
    return { name: "Game", value: "tab-1", type: "analysis", gameOrigin };
}

function makePort(overrides: Partial<SaveFilePort> = {}): SaveFilePort {
    return {
        resolvePath: vi.fn<SaveFilePort["resolvePath"]>(
            async (_directory, filename) => `/docs/${filename}`,
        ),
        choosePath: vi.fn<SaveFilePort["choosePath"]>(async () => "/docs/chosen.pgn"),
        copyFile: vi.fn<SaveFilePort["copyFile"]>(async () => {}),
        writeGame: vi.fn<SaveFilePort["writeGame"]>(async () => ({ status: "ok" })),
        writeDatabaseGame: vi.fn<SaveFilePort["writeDatabaseGame"]>(async () => ({ status: "ok" })),
        ...overrides,
    };
}

function makeState(): SaveFileStatePort {
    return {
        saveTree: vi.fn<SaveFileStatePort["saveTree"]>(),
        updateTabOrigin: vi.fn<SaveFileStatePort["updateTabOrigin"]>(),
    };
}

describe("getDefaultGameFilename", () => {
    it("uses date and players while replacing invalid filename characters", () => {
        expect(getDefaultGameFilename({ ...headers, white: "Alice/One", black: "Bob" })).toBe(
            "2026.11.30_Alice One - Bob",
        );
    });

    it("falls back to a timestamp when headers produce no name", () => {
        expect(
            getDefaultGameFilename(
                { ...headers, white: "", black: "", event: "", date: "????.??.??" },
                fixedDate,
            ),
        ).toBe("2026-12-01_10.20_analysis");
    });
});

describe("saveFile", () => {
    it("writes a database game and then persists the tree", async () => {
        const port = makePort();
        const state = makeState();
        const result = await saveFile(
            {
                directory: "/docs",
                tab: makeTab({ kind: "database", database: "/db.sqlite", gameId: 7 }),
                headers,
                pgn: "serialized pgn\n\n",
            },
            port,
            state,
            now,
        );

        expect(result).toEqual({ status: "saved" });
        expect(port.writeDatabaseGame).toHaveBeenCalledWith("/db.sqlite", 7, "serialized pgn\n\n");
        expect(port.choosePath).not.toHaveBeenCalled();
        expect(state.saveTree).toHaveBeenCalledOnce();
    });

    it("autosaves a file origin in place without changing its origin", async () => {
        const tab = makeTab({ kind: "file", file: makeFile(), gameNumber: 2 });
        const port = makePort();
        const state = makeState();

        const result = await saveFile(
            { directory: "/docs", tab, headers, pgn: "saved pgn" },
            port,
            state,
            now,
        );

        expect(result).toEqual({ status: "saved" });
        expect(port.writeGame).toHaveBeenCalledWith("/docs/game.pgn", 2, "saved pgn");
        expect(port.choosePath).not.toHaveBeenCalled();
        expect(state.updateTabOrigin).not.toHaveBeenCalled();
        expect(state.saveTree).toHaveBeenCalledOnce();
    });

    it("copies a temporary file before promoting it and preserves its game number and count", async () => {
        const tab = makeTab({
            kind: "temp_file",
            file: makeFile("/tmp/game.pgn", 5),
            gameNumber: 3,
        });
        const order: string[] = [];
        const port = makePort({
            choosePath: vi.fn<SaveFilePort["choosePath"]>(async () => "/docs/promoted"),
            copyFile: vi.fn<SaveFilePort["copyFile"]>(async () => {
                order.push("copy");
            }),
            writeGame: vi.fn<SaveFilePort["writeGame"]>(async () => {
                order.push("write");
                return { status: "ok" };
            }),
        });
        const state = makeState();

        const result = await saveFile(
            { directory: "/docs", tab, headers, pgn: "saved pgn", isUserSave: true },
            port,
            state,
            now,
        );

        expect(result).toEqual({ status: "saved" });
        expect(order).toEqual(["copy", "write"]);
        expect(port.copyFile).toHaveBeenCalledWith("/tmp/game.pgn", "/docs/promoted.pgn");
        expect(port.writeGame).toHaveBeenCalledWith("/docs/promoted.pgn", 3, "saved pgn");
        expect(state.updateTabOrigin).toHaveBeenCalledWith("tab-1", {
            kind: "file",
            gameNumber: 3,
            file: {
                type: "file",
                name: "/docs/promoted.pgn",
                path: "/docs/promoted.pgn",
                numGames: 5,
                metadata: { tags: [], type: "game" },
                lastModified: fixedDate.getTime(),
            },
        });
        expect(state.saveTree).toHaveBeenCalledOnce();
    });

    it("returns a successful cancellation without writing or persisting", async () => {
        const port = makePort({ choosePath: vi.fn<SaveFilePort["choosePath"]>(async () => null) });
        const state = makeState();

        const result = await saveFile(
            { directory: "/docs", headers, pgn: "pgn" },
            port,
            state,
            now,
        );

        expect(result).toEqual({ status: "cancelled" });
        expect(port.writeGame).not.toHaveBeenCalled();
        expect(state.saveTree).not.toHaveBeenCalled();
    });

    it("uses the injected clock for the fallback filename", async () => {
        const port = makePort();
        const blankHeaders: GameHeaders = {
            ...headers,
            event: "",
            white: "",
            black: "",
            date: "????.??.??",
        };

        await saveFile(
            { directory: "/docs", headers: blankHeaders, pgn: "pgn" },
            port,
            makeState(),
            now,
        );

        expect(port.resolvePath).toHaveBeenCalledWith("/docs", "2026-12-01_10.20_analysis.pgn");
    });

    it("keeps write failures typed and skips state changes", async () => {
        const failure = new CommandError("backend write failed");
        const port = makePort({
            writeGame: vi.fn<SaveFilePort["writeGame"]>(async () => ({
                status: "error",
                error: failure,
            })),
        });
        const state = makeState();

        const result = await saveFile(
            { directory: "/docs", headers, pgn: "pgn" },
            port,
            state,
            now,
        );

        expect(result).toEqual({ status: "command-error", error: failure });
        expect(state.saveTree).not.toHaveBeenCalled();
        expect(state.updateTabOrigin).not.toHaveBeenCalled();
    });
});
