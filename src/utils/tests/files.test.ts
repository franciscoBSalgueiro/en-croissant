import type { tempDir } from "@tauri-apps/api/path";
import type { commands } from "@/bindings";
import { getDefaultStore } from "jotai";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { FileMetadata } from "@/application/files/types";
import type { Tab } from "@/application/tabs/types";
import {
    activeTabAtom,
    defaultPanelTabAtom,
    recentFilesAtom,
    tabFamily,
    tabsAtom,
} from "@/state/atoms";
import { openFile } from "@/utils/files";

const mocks = vi.hoisted(() => ({
    tempDir: vi.fn<typeof tempDir>(),
    countPgnGames: vi.fn<typeof commands.countPgnGames>(),
    readGames: vi.fn<typeof commands.readGames>(),
    lexPgn: vi.fn<typeof commands.lexPgn>(),
}));

vi.mock(import("@tauri-apps/api/path"), async (importOriginal) => ({
    ...(await importOriginal()),
    tempDir: mocks.tempDir,
}));

vi.mock("@/bindings", () => ({
    commands: {
        countPgnGames: mocks.countPgnGames,
        readGames: mocks.readGames,
        lexPgn: mocks.lexPgn,
    },
}));

function makeFile(overrides: Partial<FileMetadata> = {}): FileMetadata {
    return {
        type: "file",
        name: "collection.pgn",
        path: "/docs/collection.pgn",
        numGames: 5,
        metadata: { type: "game", tags: [] },
        lastModified: 1,
        ...overrides,
    };
}

const tokenFixture = [
    { type: "Header", value: { tag: "White", value: "Alice" } },
    { type: "Header", value: { tag: "Black", value: "Bob" } },
    { type: "San", value: "e4" },
    { type: "Outcome", value: "*" },
] as const;

const store = getDefaultStore();
const setTabs: React.Dispatch<React.SetStateAction<Tab[]>> = (update) => {
    store.set(tabsAtom, (previous) => (typeof update === "function" ? update(previous) : update));
};
const setActiveTab: React.Dispatch<React.SetStateAction<string | null>> = (value) => {
    store.set(activeTabAtom, (previous) => (typeof value === "function" ? value(previous) : value));
};

beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(Math, "random").mockReturnValue(0);
    sessionStorage.clear();
    store.set(tabsAtom, []);
    store.set(activeTabAtom, null);
    store.set(recentFilesAtom, []);
    store.set(defaultPanelTabAtom, "info");
    store.set(tabFamily("00000000"), "info");
    mocks.tempDir.mockResolvedValue("/tmp");
    mocks.countPgnGames.mockResolvedValue({ status: "ok", data: 5 });
    mocks.readGames.mockResolvedValue({ status: "ok", data: ["from disk"] });
    mocks.lexPgn.mockResolvedValue({ status: "ok", data: [...tokenFixture] });
});

afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
});

test("raw path uses supplied PGN and game number through the real file-open use case", async () => {
    const id = await openFile("/docs/raw.pgn", setTabs, setActiveTab, {
        pgn: "supplied pgn",
        gameNumber: 3,
    });

    expect(id).toBe("00000000");
    expect(mocks.countPgnGames).toHaveBeenCalledWith("/docs/raw.pgn");
    expect(mocks.readGames).not.toHaveBeenCalled();
    expect(mocks.lexPgn).toHaveBeenCalledTimes(2);
    expect(store.get(tabsAtom)).toMatchObject([
        {
            name: "Alice - Bob",
            value: id,
            type: "analysis",
            gameOrigin: {
                kind: "file",
                gameNumber: 3,
                file: {
                    type: "file",
                    name: "/docs/raw.pgn",
                    path: "/docs/raw.pgn",
                    numGames: 5,
                    metadata: { type: "game", tags: [] },
                    lastModified: expect.any(Number),
                },
            },
        },
    ]);
    expect(JSON.parse(sessionStorage.getItem(id)!)).toMatchObject({
        version: 0,
        state: { root: { children: [expect.objectContaining({ san: "e4" })] } },
    });
    expect(store.get(activeTabAtom)).toBe(id);
});

test.each([
    [false, "file"],
    [true, "temp_file"],
] as const)(
    "metadata file preserves regular/temp origin and selects repertoire practice",
    async (inTemp, origin) => {
        const file = makeFile({
            path: inTemp ? "/tmp/repertoire.pgn" : "/docs/repertoire.pgn",
            metadata: { type: "repertoire", tags: ["opening"] },
        });
        mocks.tempDir.mockResolvedValue("/tmp");

        await openFile(file, setTabs, setActiveTab, { pgn: "provided repertoire", gameNumber: 4 });

        expect(mocks.readGames).not.toHaveBeenCalled();
        expect(mocks.lexPgn).toHaveBeenCalledTimes(1);
        expect(store.get(tabsAtom)[0]).toMatchObject({
            name: file.name,
            gameOrigin: { kind: origin, file, gameNumber: 4 },
        });
        expect(store.get(tabFamily("00000000"))).toBe("practice");
        expect(store.get(recentFilesAtom)).toEqual([
            {
                name: file.name,
                path: file.path,
                type: "repertoire",
                lastOpened: expect.any(Number),
            },
        ]);
    },
);

test("metadata file reads the requested game when PGN is omitted and records its recent-file metadata", async () => {
    const file = makeFile();
    await openFile(file, setTabs, setActiveTab, { gameNumber: 2 });

    expect(mocks.readGames).toHaveBeenCalledWith(file.path, 2, 2);
    expect(mocks.lexPgn).toHaveBeenCalledTimes(1);
    expect(store.get(tabsAtom)[0].gameOrigin).toEqual({ kind: "file", file, gameNumber: 2 });
    expect(store.get(recentFilesAtom)).toEqual([
        { name: file.name, path: file.path, type: "game", lastOpened: expect.any(Number) },
    ]);
    expect(store.get(tabFamily("00000000"))).toBe("info");
});
