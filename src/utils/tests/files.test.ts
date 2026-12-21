import type { DirEntry } from "@tauri-apps/plugin-fs";
import { beforeEach, expect, test, vi } from "vitest";
import { processEntriesRecursively } from "@/components/files/file";

const { readDir } = vi.hoisted(() => ({ readDir: vi.fn<(path: string) => Promise<DirEntry[]>>() }));

vi.mock("@tauri-apps/plugin-fs", () => ({
    exists: async () => true,
    readDir,
    readTextFile: async () => JSON.stringify({ type: "game", tags: [] }),
    writeTextFile: async () => {},
}));
vi.mock("@tauri-apps/api/path", () => ({
    BaseDirectory: { AppLocalData: 15 },
    basename: async (path: string) => path.split("/").pop(),
    join: async (...parts: string[]) => parts.join("/"),
}));
vi.mock("@/bindings", () => ({
    commands: {
        getFileMetadata: async () => ({ status: "ok", data: { last_modified: 0 } }),
        countPgnGames: async () => ({ status: "ok", data: 1 }),
    },
}));

const file = (name: string): DirEntry => ({
    name,
    isFile: true,
    isDirectory: false,
    isSymlink: false,
});
const directory = (name: string): DirEntry => ({
    name,
    isFile: false,
    isDirectory: true,
    isSymlink: false,
});

beforeEach(() => {
    // like the fs plugin, which rejects a path with a hidden directory
    readDir.mockReset().mockImplementation(async (path: string) => {
        if (path.includes("/.")) throw new Error(`forbidden path: ${path}`);
        return [file("nested.pgn"), directory(".git")];
    });
});

test("skips hidden directories at every level", async () => {
    const entries = await processEntriesRecursively("/docs", [
        directory(".git"),
        directory("openings"),
        file("game.pgn"),
    ]);

    expect(entries.map((entry) => entry.path)).toEqual(["/docs/openings", "/docs/game.pgn"]);
    expect(entries[0]).toMatchObject({ children: [{ path: "/docs/openings/nested.pgn" }] });
    expect(readDir).toHaveBeenCalledTimes(1);
});

test("lists hidden PGN files", async () => {
    const entries = await processEntriesRecursively("/docs", [
        file(".game.pgn"),
        file(".DS_Store"),
    ]);

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ type: "file", name: ".game", path: "/docs/.game.pgn" });
});
