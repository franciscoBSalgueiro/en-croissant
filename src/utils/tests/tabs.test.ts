import { beforeEach, expect, test, vi } from "vitest";
import { createTreeStore } from "@/state/store/tree";
import { defaultTree } from "@/utils/treeReducer";

const { mockWriteDbGame, mockMutate, mockSaveDialog } = vi.hoisted(() => ({
    mockWriteDbGame: vi.fn(),
    mockMutate: vi.fn(),
    mockSaveDialog: vi.fn(),
}));

vi.mock("@tauri-apps/api/path", () => ({
    resolve: vi.fn(),
    tempDir: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
    save: mockSaveDialog,
}));

vi.mock("@tauri-apps/plugin-fs", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tauri-apps/plugin-fs")>();
    return {
        ...actual,
        copyFile: vi.fn(),
    };
});

vi.mock("@/bindings", () => ({
    commands: {
        writeDbGame: mockWriteDbGame,
    },
}));

vi.mock("swr", () => ({
    mutate: mockMutate,
}));

import { getGameNavigationTarget, saveToFile, type Tab } from "@/utils/tabs";

beforeEach(() => {
    vi.clearAllMocks();
    mockWriteDbGame.mockResolvedValue({ status: "ok", data: null });
    mockMutate.mockResolvedValue([]);
});

test("saveToFile writes database game and invalidates SWR database caches", async () => {
    const store = createTreeStore();
    store.setState({
        ...defaultTree(),
        dirty: true,
    });

    const tab: Tab = {
        name: "Test Game",
        value: "tab-1",
        type: "analysis",
        gameOrigin: {
            kind: "database",
            database: "/tmp/games.db3",
            gameId: 42,
        },
    };

    const result = await saveToFile({
        dir: "/tmp",
        tab,
        setTabs: vi.fn(),
        store,
    });

    expect(result).toBe(true);
    expect(mockSaveDialog).not.toHaveBeenCalled();
    expect(mockWriteDbGame).toHaveBeenCalledTimes(1);
    expect(mockWriteDbGame).toHaveBeenCalledWith("/tmp/games.db3", 42, expect.any(String));
    expect(store.getState().dirty).toBe(false);

    expect(mockMutate).toHaveBeenCalledTimes(1);
    const [matcher, data, options] = mockMutate.mock.calls[0];
    expect(typeof matcher).toBe("function");
    expect(data).toBeUndefined();
    expect(options).toEqual({ revalidate: true });

    expect(matcher("databases")).toBe(true);
    expect(matcher(["games", "/tmp/games.db3", {}])).toBe(true);
    expect(matcher(["position-games", "/tmp/games.db3"])).toBe(true);
    expect(matcher(["tournament-games", "/tmp/games.db3"])).toBe(true);
    expect(matcher(["players", "/tmp/games.db3"])).toBe(true);
    expect(matcher(["tournaments", "/tmp/games.db3"])).toBe(true);
    expect(matcher(["player-game-info", "/tmp/games.db3"])).toBe(true);

    expect(matcher("engines")).toBe(false);
    expect(matcher(["file-directory", "/tmp"])).toBe(false);
});

test("getGameNavigationTarget clamps jumps to the available games", () => {
    expect(getGameNavigationTarget(0, 4, 2)).toBe(0);
    expect(getGameNavigationTarget(-1, 4, 2)).toBe(0);
    expect(getGameNavigationTarget(3, 4, 2)).toBe(3);
    expect(getGameNavigationTarget(99, 4, 2)).toBe(3);
});

test("getGameNavigationTarget ignores empty or unchanged targets", () => {
    expect(getGameNavigationTarget(2, 4, 2)).toBeNull();
    expect(getGameNavigationTarget(0, 0, 0)).toBeNull();
    expect(getGameNavigationTarget(0, 1, 0)).toBeNull();
    expect(getGameNavigationTarget(5, 1, 0)).toBeNull();
});
