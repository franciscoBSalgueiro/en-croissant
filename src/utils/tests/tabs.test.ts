import type { resolve, tempDir } from "@tauri-apps/api/path";
import type { save } from "@tauri-apps/plugin-dialog";
import type { copyFile } from "@tauri-apps/plugin-fs";
import type { error } from "@tauri-apps/plugin-log";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import legacyFileOpenSession from "./fixtures/legacy-file-open-session.json";
import type { commands } from "@/bindings";
import type { FileMetadata } from "@/components/files/file";
import { createStore } from "jotai/vanilla";
import { activeTabAtom, tabsAtom } from "@/state/atoms";
import { createTreeStore } from "@/state/store/tree";
import {
    createTab,
    genID,
    getTabFile,
    getTabGameNumber,
    isInTempDir,
    isPersistentGameOrigin,
    saveToFile,
    type Tab,
    tabSchema,
} from "@/utils/tabs";
import { defaultTree } from "@/utils/treeReducer";

type SetTabs = Parameters<typeof createTab>[0]["setTabs"];
type SetActiveTab = Parameters<typeof createTab>[0]["setActiveTab"];

const mocks = vi.hoisted(() => ({
    resolve: vi.fn<typeof resolve>(),
    tempDir: vi.fn<typeof tempDir>(),
    save: vi.fn<typeof save>(),
    copyFile: vi.fn<typeof copyFile>(),
    writeGame: vi.fn<typeof commands.writeGame>(),
    writeDbGame: vi.fn<typeof commands.writeDbGame>(),
    lexPgn: vi.fn<typeof commands.lexPgn>(),
}));

vi.mock(import("@tauri-apps/api/path"), async (importOriginal) => ({
    ...(await importOriginal()),
    resolve: mocks.resolve,
    tempDir: mocks.tempDir,
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({ save: mocks.save }));

vi.mock(import("@tauri-apps/plugin-fs"), async (importOriginal) => ({
    ...(await importOriginal()),
    copyFile: mocks.copyFile,
}));

vi.mock("@tauri-apps/plugin-log", () => ({ error: vi.fn<typeof error>() }));

vi.mock("@/bindings", () => ({
    commands: {
        lexPgn: mocks.lexPgn,
        writeGame: mocks.writeGame,
        writeDbGame: mocks.writeDbGame,
    },
}));

function makeFile(overrides: Partial<FileMetadata> = {}): FileMetadata {
    return {
        type: "file",
        name: "game.pgn",
        path: "/documents/game.pgn",
        numGames: 1,
        metadata: { type: "game", tags: [] },
        lastModified: 1,
        ...overrides,
    };
}

function makeTab(overrides: Partial<Tab> = {}): Tab {
    return {
        name: "Test",
        value: "tab-1",
        type: "analysis",
        gameOrigin: { kind: "none" },
        ...overrides,
    };
}

function createSetTabs(initial: Tab[] = []) {
    let tabs = initial;
    const setTabs = vi.fn<SetTabs>((update) => {
        tabs = typeof update === "function" ? update(tabs) : update;
    });
    return {
        setTabs,
        getTabs: () => tabs,
    };
}

function storeWithE4() {
    const store = createTreeStore();
    store.getState().makeMoves({ payload: ["e4"] });
    return store;
}

function header(tag: string, value: string) {
    return { type: "Header" as const, value: { tag, value } };
}

const savedAt = "2024-05-06T07:08:09.000Z";

beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(savedAt));
    sessionStorage.clear();
    mocks.resolve.mockImplementation(async (dir: string, name: string) => `${dir}/${name}`);
    mocks.tempDir.mockResolvedValue("/tmp");
    mocks.save.mockResolvedValue("/saved/game.pgn");
    mocks.copyFile.mockResolvedValue(undefined);
    mocks.writeGame.mockResolvedValue({ status: "ok", data: null });
    mocks.writeDbGame.mockResolvedValue({ status: "ok", data: null });
    mocks.lexPgn.mockResolvedValue({
        status: "ok",
        data: [
            { type: "San", value: "e4" },
            { type: "Outcome", value: "*" },
        ],
    });
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    sessionStorage.clear();
});

test("should generate an eight-character hexadecimal tab id", () => {
    vi.spyOn(Math, "random").mockReturnValueOnce(0).mockReturnValueOnce(0.5);
    expect(genID()).toBe("00008000");
});

test.each(["file", "temp_file"] as const)(
    "should expose %s origin file metadata and game numbers",
    (kind) => {
        const file = makeFile();
        const tab = makeTab({ gameOrigin: { kind, file, gameNumber: 7 } });
        expect(getTabFile(tab)).toBe(file);
        expect(getTabGameNumber(tab)).toBe(7);
        expect(isPersistentGameOrigin(tab)).toBe(true);
    },
);

test("should treat none origins as non-persistent and fileless", () => {
    const tab = makeTab({ gameOrigin: { kind: "none" } });
    expect(getTabFile(tab)).toBeUndefined();
    expect(getTabGameNumber(tab)).toBe(0);
    expect(isPersistentGameOrigin(tab)).toBe(false);
});

test.each([null, undefined])("should return the empty origin defaults for %s", (tab) => {
    expect([getTabFile(tab), getTabGameNumber(tab), isPersistentGameOrigin(tab)]).toEqual([
        undefined,
        0,
        false,
    ]);
});

test("should treat a database origin as persistent without a PGN file", () => {
    const tab = makeTab({ gameOrigin: { kind: "database", database: "master.db", gameId: 12 } });
    expect([getTabFile(tab), getTabGameNumber(tab), isPersistentGameOrigin(tab)]).toEqual([
        undefined,
        0,
        true,
    ]);
});

test("should parse database tab origins through the tab schema", () => {
    const parsed = tabSchema.safeParse({
        ...makeTab({ value: "database-tab" }),
        gameOrigin: { kind: "database", database: "master.db", gameId: 12 },
    });
    expect(parsed).toMatchObject({
        success: true,
        data: { gameOrigin: { kind: "database", database: "master.db", gameId: 12 } },
    });
});

test("should reject persisted file origins that are missing file metadata", () => {
    const parsed = tabSchema.safeParse({
        ...makeTab(),
        gameOrigin: { kind: "file", gameNumber: 0 },
    });
    expect(parsed.success).toBe(false);
});

test.each([
    makeTab({ type: "new" }),
    makeTab({ type: "play", gameOrigin: { kind: "file", file: makeFile(), gameNumber: 2 } }),
    makeTab({
        type: "puzzles",
        gameOrigin: { kind: "temp_file", file: makeFile(), gameNumber: 4 },
    }),
])("should restore a persisted $type tab with its origin", (tab) => {
    expect(tabSchema.safeParse(tab)).toEqual({ success: true, data: tab });
});

test("should normalize separators and case when checking temp paths", async () => {
    mocks.tempDir.mockResolvedValue("C:\\\\Temp");
    expect(await isInTempDir("c:/temp/game.pgn")).toBe(true);
});

test("should keep distinct temp path components after case normalization", async () => {
    mocks.tempDir.mockResolvedValue("C:\\Temp\\Straße");
    expect(await isInTempDir("C:/Temp/STRASSE/game.pgn")).toBe(false);
});

test("should reject sibling directories that only share the temp prefix", async () => {
    mocks.tempDir.mockResolvedValue("/tmp");
    expect(await isInTempDir("/tmp-archive/game.pgn")).toBe(false);
});

test("should recognize nested files when the temp directory has a trailing separator", async () => {
    mocks.tempDir.mockResolvedValue("/tmp/");
    expect(await isInTempDir("/tmp/imports/game.pgn")).toBe(true);
});

test("should recognize the exact temp directory path", async () => {
    mocks.tempDir.mockResolvedValue("/tmp");
    expect(await isInTempDir("/tmp")).toBe(true);
});

test("should append a tab without PGN to an existing workspace", async () => {
    const { setTabs, getTabs } = createSetTabs([makeTab({ value: "existing" })]);
    const setActiveTab = vi.fn<SetActiveTab>();
    const id = await createTab({
        tab: { name: "Second", type: "analysis" },
        setTabs,
        setActiveTab,
    });
    expect(getTabs()).toHaveLength(2);
    expect(getTabs()[1]).toMatchObject({ value: id, name: "Second", gameOrigin: { kind: "none" } });
    expect(setActiveTab).toHaveBeenCalledExactlyOnceWith(id);
    expect(sessionStorage.getItem(id)).toBeNull();
});

test("legacy file-open callbacks persist tabs and active tab through the session atoms", async () => {
    const store = createStore();
    const placeholder = makeTab({ value: "placeholder", type: "new" });
    store.set(tabsAtom, [placeholder]);
    store.set(activeTabAtom, "placeholder");
    const setTabs: SetTabs = (update) => {
        store.set(tabsAtom, (prev) => (typeof update === "function" ? update(prev) : update));
    };
    const setActiveTab: SetActiveTab = (update) => {
        store.set(activeTabAtom, (prev) => (typeof update === "function" ? update(prev) : update));
    };
    vi.spyOn(Math, "random").mockReturnValue(0);

    const id = await createTab({
        tab: { name: "Imported", type: "analysis" },
        setTabs,
        setActiveTab,
        pgn: "1. e4 *",
    });

    expect(id).toBe("00000000");
    expect(
        Object.fromEntries(
            ["tabs", "activeTab", id].map((key) => [key, sessionStorage.getItem(key)]),
        ),
    ).toEqual(legacyFileOpenSession);
});

test("overlapping legacy opens publish in I/O completion order and activate the last completion", async () => {
    const { setTabs, getTabs } = createSetTabs();
    const active: string[] = [];
    let activeTab: string | null = null;
    const setActiveTab: SetActiveTab = (update) => {
        activeTab = typeof update === "function" ? update(activeTab) : update;
        active.push(activeTab ?? "");
    };
    type Tokens = Extract<Awaited<ReturnType<typeof commands.lexPgn>>, { status: "ok" }>["data"];
    let finishFirst!: (tokens: Tokens) => void;
    let finishSecond!: (tokens: Tokens) => void;
    mocks.lexPgn
        .mockImplementationOnce(
            () =>
                new Promise((resolve) => (finishFirst = (data) => resolve({ status: "ok", data }))),
        )
        .mockImplementationOnce(
            () =>
                new Promise(
                    (resolve) => (finishSecond = (data) => resolve({ status: "ok", data })),
                ),
        );
    const first = createTab({
        tab: { name: "First", type: "analysis" },
        setTabs,
        setActiveTab,
        pgn: "first",
    });
    const second = createTab({
        tab: { name: "Second", type: "analysis" },
        setTabs,
        setActiveTab,
        pgn: "second",
    });
    finishSecond([{ type: "San", value: "e4" }]);
    await second;
    finishFirst([{ type: "San", value: "d4" }]);
    await first;
    expect(getTabs().map(({ name }) => name)).toEqual(["Second", "First"]);
    expect(active).toEqual([getTabs()[0].value, getTabs()[1].value]);
});

test("PGN parse failure happens before publishing a tab or seeding its session record", async () => {
    mocks.lexPgn.mockResolvedValue({ status: "error", error: "invalid PGN" });
    const { setTabs, getTabs } = createSetTabs([makeTab({ value: "existing" })]);
    const setActiveTab = vi.fn<SetActiveTab>();
    vi.spyOn(Math, "random").mockReturnValue(0);

    await expect(
        createTab({
            tab: { name: "Broken import", type: "analysis" },
            setTabs,
            setActiveTab,
            pgn: "bad pgn",
        }),
    ).rejects.toThrow("invalid PGN");

    expect(getTabs()).toEqual([makeTab({ value: "existing" })]);
    expect(setTabs).not.toHaveBeenCalled();
    expect(setActiveTab).not.toHaveBeenCalled();
    expect(sessionStorage.getItem("00000000")).toBeNull();
});

test("should replace a sole new tab with the first real tab", async () => {
    const { setTabs, getTabs } = createSetTabs([makeTab({ value: "placeholder", type: "new" })]);
    await createTab({
        tab: { name: "Analysis", type: "analysis" },
        setTabs,
        setActiveTab: vi.fn<SetActiveTab>(),
    });
    expect(getTabs()).toHaveLength(1);
    expect(getTabs()[0]).toMatchObject({ name: "Analysis", type: "analysis" });
});

test("should retain the existing placeholder when opening another new tab", async () => {
    const original = makeTab({ value: "placeholder", type: "new" });
    const { setTabs, getTabs } = createSetTabs([original]);
    const id = await createTab({
        tab: { name: "New", type: "new" },
        setTabs,
        setActiveTab: vi.fn<SetActiveTab>(),
    });
    expect(getTabs()).toEqual([original, makeTab({ name: "New", type: "new", value: id })]);
});

test("should retain the provided origin when creating the first tab", async () => {
    const { setTabs, getTabs } = createSetTabs();
    const gameOrigin = { kind: "database", database: "master.db", gameId: 12 } as const;
    const id = await createTab({
        tab: { name: "Game", type: "analysis" },
        setTabs,
        setActiveTab: vi.fn<SetActiveTab>(),
        gameOrigin,
    });
    expect(getTabs()).toEqual([makeTab({ name: "Game", value: id, gameOrigin })]);
});

test("should let the PGN keep its starting position when overriding headers without a move path", async () => {
    mocks.lexPgn.mockResolvedValue({
        status: "ok",
        data: [header("Start", "[0]"), { type: "San", value: "e4" }],
    });
    const id = await createTab({
        tab: { name: "Imported", type: "analysis" },
        setTabs: vi.fn<SetTabs>(),
        setActiveTab: vi.fn<SetActiveTab>(),
        pgn: '[Start "[0]"]\n\n1. e4 *',
        headers: defaultTree().headers,
    });
    expect(JSON.parse(sessionStorage.getItem(id)!).state.position).toEqual([0]);
});

test("should create a PGN tab with merged headers and a selected position", async () => {
    mocks.lexPgn.mockResolvedValue({
        status: "ok",
        data: [
            header("Event", "Parsed Event"),
            header("White", "Parsed White"),
            header("Black", "Parsed Black"),
            header("Annotator", "Parsed Annotator"),
            header("Source", "Club archive"),
            { type: "San", value: "e4" },
            { type: "Outcome", value: "*" },
        ],
    });
    const { setTabs } = createSetTabs([makeTab({ value: "existing" })]);
    const headers = {
        ...defaultTree().headers,
        event: "Merged Event",
        white: "Override",
        other: { Annotator: "Mine", Custom: "X" },
    };
    const id = await createTab({
        tab: { name: "Imported", type: "analysis" },
        setTabs,
        setActiveTab: vi.fn<SetActiveTab>(),
        pgn: "1. e4 *",
        headers,
        position: [0],
    });
    expect(JSON.parse(sessionStorage.getItem(id)!)).toMatchObject({
        version: 0,
        state: {
            headers: {
                event: "Merged Event",
                white: "Override",
                other: { Annotator: "Mine", Custom: "X", Source: "Club archive" },
            },
            position: [0],
            root: { children: [expect.objectContaining({ san: "e4" })] },
        },
    });
});

test("should honor an explicit move path when creating a PGN tab without headers", async () => {
    const { setTabs } = createSetTabs();
    const id = await createTab({
        tab: { name: "Position", type: "analysis" },
        setTabs,
        setActiveTab: vi.fn<SetActiveTab>(),
        pgn: "1. e4 *",
        position: [0],
    });
    const tree = JSON.parse(sessionStorage.getItem(id)!).state;
    expect(tree.position).toEqual([0]);
});

test("should preserve all existing tabs when the first of multiple tabs is a placeholder", async () => {
    const original = [makeTab({ value: "placeholder", type: "new" }), makeTab({ value: "game" })];
    const { setTabs, getTabs } = createSetTabs(original);
    await createTab({
        tab: { name: "New game", type: "analysis" },
        setTabs,
        setActiveTab: vi.fn<SetActiveTab>(),
    });
    expect(getTabs().slice(0, 2)).toEqual(original);
});

test("should preserve comments, board markings, glyphs and variations when saving PGN", async () => {
    const store = storeWithE4();
    store.getState().setComment("Center control");
    store.getState().setAnnotation("!");
    store.getState().setShapes([{ orig: "e4", dest: "e5", brush: "green" }]);
    store.getState().goToMove([]);
    store.getState().makeMoves({ payload: ["d4"] });
    const tab = makeTab({ gameOrigin: { kind: "file", file: makeFile(), gameNumber: 0 } });

    await saveToFile({ dir: "/docs", tab, setTabs: vi.fn<SetTabs>(), store });

    const pgn = mocks.writeGame.mock.calls[0][2];
    expect(pgn).toMatch(/1\. e4 \$1 \{\[%cal Ge4e5\]Center control\}\s+\(1\. d4\s*\)/);
});

test("should write database games with their database id and save the store", async () => {
    const store = storeWithE4();
    const tab = makeTab({
        gameOrigin: { kind: "database", database: "/db/master.db", gameId: 41 },
    });
    const result = await saveToFile({ dir: "/docs", tab, setTabs: vi.fn<SetTabs>(), store });
    expect(mocks.writeDbGame).toHaveBeenCalledWith(
        "/db/master.db",
        41,
        expect.stringContaining("1. e4"),
    );
    expect(mocks.writeGame).not.toHaveBeenCalled();
    expect(result).toBe(true);
    expect(store.getState().dirty).toBe(false);
});

test("should write an existing file game with its stored game number", async () => {
    const store = storeWithE4();
    const tab = makeTab({
        gameOrigin: { kind: "file", file: makeFile({ path: "/docs/game.pgn" }), gameNumber: 2 },
    });
    const result = await saveToFile({
        dir: "/docs",
        tab,
        setTabs: vi.fn<SetTabs>(),
        store,
        isUserSave: true,
    });
    expect(mocks.writeGame).toHaveBeenCalledWith(
        "/docs/game.pgn",
        2,
        expect.stringContaining("1. e4"),
    );
    expect(mocks.save).not.toHaveBeenCalled();
    expect(result).toBe(true);
    expect(store.getState().dirty).toBe(false);
});

test("should keep the store dirty when a file write fails", async () => {
    mocks.writeGame.mockResolvedValue({ status: "error", error: "disk full" });
    const store = storeWithE4();
    const tab = makeTab({
        gameOrigin: { kind: "file", file: makeFile({ path: "/docs/game.pgn" }), gameNumber: 0 },
    });
    await expect(
        saveToFile({ dir: "/docs", tab, setTabs: vi.fn<SetTabs>(), store }),
    ).rejects.toThrow("disk full");
    expect(store.getState().dirty).toBe(true);
});

test("should leave no file behind when saving is cancelled", async () => {
    mocks.save.mockResolvedValue(null);
    const store = storeWithE4();
    const result = await saveToFile({
        dir: "/docs",
        tab: makeTab(),
        setTabs: vi.fn<SetTabs>(),
        store,
        isUserSave: true,
    });
    expect(result).toBe(false);
    expect(mocks.writeGame).not.toHaveBeenCalled();
    expect(store.getState().dirty).toBe(true);
});

test("should sanitize player names in the suggested filename", async () => {
    const store = createTreeStore();
    store.getState().setHeaders({
        ...defaultTree().headers,
        white: "Alice/Bob",
        black: "C:*?",
        date: "2024.01.02",
    });
    await saveToFile({
        dir: "/docs",
        tab: makeTab(),
        setTabs: vi.fn<SetTabs>(),
        store,
        isUserSave: true,
    });
    expect(mocks.save.mock.calls[0][0]?.defaultPath).toBe("/docs/2024.01.02_Alice Bob - C.pgn");
});

test("should trim the date and collapse whitespace in a suggested filename", async () => {
    const store = createTreeStore();
    store.getState().setHeaders({
        ...defaultTree().headers,
        date: " 2024.01.02 ",
        event: "  Club   night  ",
    });

    await saveToFile({ dir: "/docs", tab: makeTab(), setTabs: vi.fn<SetTabs>(), store });

    expect(mocks.save).toHaveBeenCalledExactlyOnceWith({
        defaultPath: "/docs/2024.01.02_Club night.pgn",
        filters: [{ name: "PGN", extensions: ["pgn"] }],
    });
});

test("should use a date-only filename when player names are unusable", async () => {
    const store = createTreeStore();
    store.getState().setHeaders({
        ...defaultTree().headers,
        white: "?",
        black: "?",
        event: "",
        date: "2024.03.04",
    });
    await saveToFile({
        dir: "/docs",
        tab: makeTab(),
        setTabs: vi.fn<SetTabs>(),
        store,
        isUserSave: true,
    });
    expect(mocks.save.mock.calls[0][0]?.defaultPath).toBe("/docs/2024.03.04.pgn");
});

test("should use the game name alone when the date is a PGN placeholder", async () => {
    const store = createTreeStore();
    store.getState().setHeaders({ ...defaultTree().headers, event: "Club match", date: "????.??" });
    await saveToFile({ dir: "/docs", tab: makeTab(), setTabs: vi.fn<SetTabs>(), store });
    expect(mocks.save.mock.calls[0][0]?.defaultPath).toBe("/docs/Club match.pgn");
});

test.each([undefined, "????.??.??"])(
    "should fall back to a timestamped analysis filename with date %s and no game name",
    async (date) => {
        const store = createTreeStore();
        store.getState().setHeaders({ ...defaultTree().headers, date });
        await saveToFile({
            dir: "/docs",
            tab: makeTab(),
            setTabs: vi.fn<SetTabs>(),
            store,
            isUserSave: true,
        });
        expect(mocks.save.mock.calls[0][0]?.defaultPath).toBe(
            "/docs/2024-05-06_07.08_analysis.pgn",
        );
    },
);

test.each([
    ["/saved/foo", "/saved/foo.pgn"],
    ["/saved/foo.pgn", "/saved/foo.pgn"],
])("should resolve the chosen save path %s to %s", async (choice, expected) => {
    mocks.save.mockResolvedValue(choice);
    const store = storeWithE4();
    await saveToFile({
        dir: "/docs",
        tab: makeTab(),
        setTabs: createSetTabs([makeTab()]).setTabs,
        store,
        isUserSave: true,
    });
    expect(mocks.writeGame).toHaveBeenCalledWith(expected, 0, expect.stringContaining("1. e4"));
});

test("should save without changing tab state when no tab is supplied", async () => {
    const store = storeWithE4();
    const setTabs = vi.fn<SetTabs>();
    await saveToFile({ dir: "/docs", tab: undefined, setTabs, store });
    expect(mocks.writeGame).toHaveBeenCalledExactlyOnceWith(
        "/saved/game.pgn",
        0,
        expect.stringContaining("1. e4"),
    );
    expect(setTabs).not.toHaveBeenCalled();
});

test("should autosave temporary files in place without prompting", async () => {
    const store = storeWithE4();
    const tab = makeTab({
        gameOrigin: {
            kind: "temp_file",
            file: makeFile({ path: "/tmp/game.pgn", numGames: 4 }),
            gameNumber: 1,
        },
    });
    const result = await saveToFile({
        dir: "/docs",
        tab,
        setTabs: createSetTabs([tab]).setTabs,
        store,
    });
    expect(result).toBe(true);
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.writeGame).toHaveBeenCalledWith(
        "/tmp/game.pgn",
        1,
        expect.stringContaining("1. e4"),
    );
});

test("should promote a manually saved temporary file by copying before writing", async () => {
    mocks.save.mockResolvedValue("/docs/promoted.pgn");
    let copyCompleted = false;
    mocks.copyFile.mockImplementationOnce(async () => {
        await Promise.resolve();
        copyCompleted = true;
    });
    mocks.writeGame.mockImplementationOnce(async () => {
        expect(copyCompleted).toBe(true);
        return { status: "ok", data: null };
    });
    const tempFile = makeFile({ path: "/tmp/game.pgn", numGames: 5 });
    const target = makeTab({
        value: "target",
        gameOrigin: { kind: "temp_file", file: tempFile, gameNumber: 3 },
    });
    const other = makeTab({ value: "other" });
    const { setTabs, getTabs } = createSetTabs([target, other]);
    const store = storeWithE4();
    await saveToFile({ dir: "/docs", tab: target, setTabs, store, isUserSave: true });
    expect(mocks.copyFile).toHaveBeenCalledWith("/tmp/game.pgn", "/docs/promoted.pgn");
    expect(mocks.writeGame).toHaveBeenCalledWith(
        "/docs/promoted.pgn",
        3,
        expect.stringContaining("1. e4"),
    );
    expect(getTabs()[0].gameOrigin).toEqual({
        kind: "file",
        gameNumber: 3,
        file: expect.objectContaining({
            path: "/docs/promoted.pgn",
            numGames: 5,
            name: "/docs/promoted.pgn",
            type: "file",
            metadata: { type: "game", tags: [] },
            lastModified: Date.parse(savedAt),
        }),
    });
    expect(getTabs()[1]).toBe(other);
});
