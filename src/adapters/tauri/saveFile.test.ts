import { describe, expect, it, vi } from "vitest";
import { CommandError } from "@/application/errors";
import { createTauriSaveFileAdapter, type SaveFileTauriApi } from "./saveFile";

function makeApi(overrides: Partial<SaveFileTauriApi> = {}): SaveFileTauriApi {
    return {
        resolve: vi.fn<SaveFileTauriApi["resolve"]>(
            async (_directory, filename) => `/docs/${filename}`,
        ),
        save: vi.fn<SaveFileTauriApi["save"]>(async () => "/docs/chosen.pgn"),
        copyFile: vi.fn<SaveFileTauriApi["copyFile"]>(async () => {}),
        writeGame: vi.fn<SaveFileTauriApi["writeGame"]>(async () => ({ status: "ok", data: null })),
        writeDatabaseGame: vi.fn<SaveFileTauriApi["writeDatabaseGame"]>(async () => ({
            status: "ok",
            data: null,
        })),
        ...overrides,
    };
}

describe("Tauri save-file adapter", () => {
    it("maps command error results to CommandError while preserving the raw message", async () => {
        const api = makeApi({
            writeGame: vi.fn<SaveFileTauriApi["writeGame"]>(async () => ({
                status: "error",
                error: "raw backend message",
            })),
        });
        const port = createTauriSaveFileAdapter(api);

        const result = await port.writeGame("/docs/game.pgn", 0, "pgn");

        expect(result).toHaveProperty("status", "error");
        expect(result).toHaveProperty("error", expect.any(CommandError));
        expect(result).toHaveProperty("error.rawMessage", "raw backend message");
    });

    it("leaves rejected path, dialog, and copy operations as rejections", async () => {
        const pathFailure = new Error("path unavailable");
        const pathPort = createTauriSaveFileAdapter(
            makeApi({
                resolve: vi.fn<SaveFileTauriApi["resolve"]>(async () =>
                    Promise.reject(pathFailure),
                ),
            }),
        );
        await expect(pathPort.resolvePath("/docs", "game.pgn")).rejects.toBe(pathFailure);

        const dialogFailure = new Error("picker unavailable");
        const dialogPort = createTauriSaveFileAdapter(
            makeApi({
                save: vi.fn<SaveFileTauriApi["save"]>(async () => Promise.reject(dialogFailure)),
            }),
        );
        await expect(dialogPort.choosePath("/docs/game.pgn")).rejects.toBe(dialogFailure);

        const copyFailure = new Error("copy unavailable");
        const copyPort = createTauriSaveFileAdapter(
            makeApi({
                copyFile: vi.fn<SaveFileTauriApi["copyFile"]>(async () =>
                    Promise.reject(copyFailure),
                ),
            }),
        );
        await expect(copyPort.copyFile("/tmp/game.pgn", "/docs/game.pgn")).rejects.toBe(
            copyFailure,
        );
    });

    it("adds the PGN save filter and forwards file and database commands", async () => {
        const api = makeApi();
        const port = createTauriSaveFileAdapter(api);

        await port.resolvePath("/docs", "game.pgn");
        await port.choosePath("/docs/game.pgn");
        await port.copyFile("/tmp/game.pgn", "/docs/game.pgn");
        await port.writeGame("/docs/game.pgn", 3, "pgn");
        await port.writeDatabaseGame("/docs/db.sqlite", 8, "pgn");

        expect(api.resolve).toHaveBeenCalledWith("/docs", "game.pgn");
        expect(api.save).toHaveBeenCalledWith({
            defaultPath: "/docs/game.pgn",
            filters: [{ name: "PGN", extensions: ["pgn"] }],
        });
        expect(api.copyFile).toHaveBeenCalledWith("/tmp/game.pgn", "/docs/game.pgn");
        expect(api.writeGame).toHaveBeenCalledWith("/docs/game.pgn", 3, "pgn");
        expect(api.writeDatabaseGame).toHaveBeenCalledWith("/docs/db.sqlite", 8, "pgn");
    });
});
