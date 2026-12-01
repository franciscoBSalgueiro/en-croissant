import { getDefaultStore } from "jotai";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { defaultPanelTabAtom, recentFilesAtom, tabFamily } from "@/state/atoms";
import type { FileMetadata } from "@/components/files/file";
import { openFile } from "@/utils/files";

const mocks = vi.hoisted(() => ({
    countPgnGames: vi.fn(),
    readGames: vi.fn(),
    parsePGN: vi.fn(),
    getGameName: vi.fn(),
    createTab: vi.fn(),
    isInTempDir: vi.fn(),
}));

vi.mock("@/bindings", () => ({
    commands: { countPgnGames: mocks.countPgnGames, readGames: mocks.readGames },
}));
vi.mock("../chess", () => ({ parsePGN: mocks.parsePGN }));
vi.mock("../tabs", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../tabs")>()),
    createTab: mocks.createTab,
    isInTempDir: mocks.isInTempDir,
}));
vi.mock("../treeReducer", () => ({ getGameName: mocks.getGameName }));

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

const setTabs = vi.fn();
const setActiveTab = vi.fn();

beforeEach(() => {
    vi.resetAllMocks();
    const store = getDefaultStore();
    store.set(recentFilesAtom, []);
    store.set(defaultPanelTabAtom, "info");
    store.set(tabFamily("tab-opened"), "info");
    mocks.countPgnGames.mockResolvedValue({ status: "ok", data: 5 });
    mocks.readGames.mockResolvedValue({ status: "ok", data: ["from disk"] });
    mocks.parsePGN.mockResolvedValue({ headers: { event: "Test" } });
    mocks.getGameName.mockReturnValue("Parsed game");
    mocks.createTab.mockResolvedValue("tab-opened");
    mocks.isInTempDir.mockResolvedValue(false);
});

afterEach(() => {
    getDefaultStore().set(recentFilesAtom, []);
});

test("raw path uses supplied PGN and game number while retaining synthesized file metadata", async () => {
    await openFile("/docs/raw.pgn", setTabs, setActiveTab, { pgn: "supplied pgn", gameNumber: 3 });

    expect(mocks.countPgnGames).toHaveBeenCalledWith("/docs/raw.pgn");
    expect(mocks.readGames).not.toHaveBeenCalled();
    expect(mocks.createTab).toHaveBeenCalledWith({
        tab: { name: "Parsed game", type: "analysis" },
        setTabs,
        setActiveTab,
        pgn: "supplied pgn",
        gameOrigin: {
            kind: "file",
            file: {
                type: "file",
                name: "/docs/raw.pgn",
                path: "/docs/raw.pgn",
                numGames: 5,
                metadata: { type: "game", tags: [] },
                lastModified: expect.any(Number),
            },
            gameNumber: 3,
        },
    });
});

test.each([
    [false, "file"],
    [true, "temp_file"],
] as const)(
    "metadata file preserves %s temp classification and opens game %s",
    async (inTemp, origin) => {
        const file = makeFile({ metadata: { type: "repertoire", tags: ["opening"] } });
        mocks.isInTempDir.mockResolvedValue(inTemp);

        await openFile(file, setTabs, setActiveTab, { pgn: "provided repertoire", gameNumber: 4 });

        expect(mocks.readGames).not.toHaveBeenCalled();
        expect(mocks.createTab).toHaveBeenCalledWith({
            tab: { name: file.name, type: "analysis" },
            setTabs,
            setActiveTab,
            pgn: "provided repertoire",
            gameOrigin: { kind: origin, file, gameNumber: 4 },
        });
        expect(getDefaultStore().get(tabFamily("tab-opened"))).toBe("practice");
        expect(getDefaultStore().get(recentFilesAtom)).toEqual([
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
    const file = makeFile({ metadata: { type: "game", tags: [] } });
    await openFile(file, setTabs, setActiveTab, { gameNumber: 2 });

    expect(mocks.readGames).toHaveBeenCalledWith(file.path, 2, 2);
    expect(mocks.createTab).toHaveBeenCalledWith(
        expect.objectContaining({
            pgn: "from disk",
            gameOrigin: { kind: "file", file, gameNumber: 2 },
        }),
    );
    expect(getDefaultStore().get(recentFilesAtom)).toEqual([
        { name: file.name, path: file.path, type: "game", lastOpened: expect.any(Number) },
    ]);
    expect(getDefaultStore().get(tabFamily("tab-opened"))).toBe("info");
});
