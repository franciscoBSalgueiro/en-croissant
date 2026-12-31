import { copyFile } from "@tauri-apps/plugin-fs";
import { beforeEach, expect, test, vi } from "vitest";
import { commands } from "@/bindings";
import { runReport } from "@/state/store/reports";
import { getPGN, parsePGN } from "@/utils/chess";
import { analyzePgnFileInBatch, type BatchAnalysisSettings } from "../batchAnalysis";

vi.mock("@tauri-apps/plugin-fs", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tauri-apps/plugin-fs")>();
    return {
        ...actual,
        copyFile: vi.fn(),
    };
});

vi.mock("@/bindings", () => ({
    commands: {
        readGames: vi.fn(),
        writeGame: vi.fn(),
    },
}));

vi.mock("@/state/store/reports", () => ({
    runReport: vi.fn(),
}));

vi.mock("@/utils/chess", () => ({
    parsePGN: vi.fn(),
    getPGN: vi.fn(),
}));

const file = {
    type: "file" as const,
    name: "games",
    path: "/tmp/games.pgn",
    numGames: 3,
    metadata: { type: "game" as const, tags: [] },
    lastModified: 0,
};

const settings: BatchAnalysisSettings = {
    enginePath: "/engine",
    engineSettings: [],
    goMode: { t: "Time", c: 100 },
    showVariations: true,
    annotateNovelties: false,
    referenceDb: null,
    reversed: false,
    createBackup: false,
};

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(commands.readGames).mockImplementation(async (_path, start) => ({
        status: "ok",
        data: [`pgn-${start}`],
    }));
    vi.mocked(commands.writeGame).mockResolvedValue({ status: "ok", data: null });
    vi.mocked(runReport).mockResolvedValue("completed");
    vi.mocked(parsePGN).mockImplementation(async (pgn) => {
        return {
            headers: { white: `White ${pgn}`, black: `Black ${pgn}` },
            root: { pgn },
        } as any;
    });
    vi.mocked(getPGN).mockImplementation(
        (root) => `analyzed-${(root as unknown as { pgn: string }).pgn}`,
    );
});

test("analyzes and writes every game in index order", async () => {
    const result = await analyzePgnFileInBatch(file, settings);

    expect(result.status).toBe("completed");
    expect(result.completed).toBe(3);
    expect(result.failures).toHaveLength(0);

    expect(commands.readGames).toHaveBeenNthCalledWith(1, file.path, 0, 0);
    expect(commands.readGames).toHaveBeenNthCalledWith(2, file.path, 1, 1);
    expect(commands.readGames).toHaveBeenNthCalledWith(3, file.path, 2, 2);

    expect(commands.writeGame).toHaveBeenNthCalledWith(1, file.path, 0, "analyzed-pgn-0\n\n");
    expect(commands.writeGame).toHaveBeenNthCalledWith(2, file.path, 1, "analyzed-pgn-1\n\n");
    expect(commands.writeGame).toHaveBeenNthCalledWith(3, file.path, 2, "analyzed-pgn-2\n\n");
});

test("stops before writing the current game when cancelled", async () => {
    let cancelled = false;
    vi.mocked(runReport).mockImplementationOnce(async () => {
        cancelled = true;
        return "completed";
    });

    const result = await analyzePgnFileInBatch(file, settings, {
        isCancelled: () => cancelled,
    });

    expect(result.status).toBe("cancelled");
    expect(result.completed).toBe(0);
    expect(commands.writeGame).not.toHaveBeenCalled();
});

test("records a failed game and continues with the next one", async () => {
    vi.mocked(runReport)
        .mockRejectedValueOnce(new Error("engine boom"))
        .mockResolvedValueOnce("completed")
        .mockResolvedValueOnce("completed");

    const result = await analyzePgnFileInBatch(file, settings);

    expect(result.status).toBe("failed");
    expect(result.completed).toBe(2);
    expect(result.failures).toEqual([expect.objectContaining({ index: 0, error: "engine boom" })]);
    expect(commands.writeGame).toHaveBeenNthCalledWith(1, file.path, 1, expect.any(String));
    expect(commands.writeGame).toHaveBeenNthCalledWith(2, file.path, 2, expect.any(String));
});

test("creates a backup before analyzing", async () => {
    const result = await analyzePgnFileInBatch(file, { ...settings, createBackup: true });

    expect(copyFile).toHaveBeenCalledTimes(1);
    expect(vi.mocked(copyFile).mock.calls[0][0]).toBe(file.path);
    expect(String(vi.mocked(copyFile).mock.calls[0][1])).toMatch(/games\.pgn\.backup-.*\.bak$/);
    expect(result.backupPath).toMatch(/games\.pgn\.backup-.*\.bak$/);
});
