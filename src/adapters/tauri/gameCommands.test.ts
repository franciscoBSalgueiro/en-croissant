import { beforeEach, describe, expect, it, vi } from "vitest";

const commandMocks = vi.hoisted(() => ({
    makeGameMove: vi.fn(),
    takeBackGameMove: vi.fn(),
    resignGame: vi.fn(),
    abortGame: vi.fn(),
}));

vi.mock("@/bindings", () => ({ commands: commandMocks }));

import { tauriGameCommands } from "./gameCommands";

beforeEach(() => vi.resetAllMocks());

describe("tauriGameCommands", () => {
    it("maps command status without converting status failures to thrown errors", async () => {
        commandMocks.makeGameMove.mockResolvedValue({ status: "error", error: "illegal move" });
        commandMocks.takeBackGameMove.mockResolvedValue({ status: "ok", data: {} });
        commandMocks.resignGame.mockResolvedValue({ status: "ok", data: {} });
        commandMocks.abortGame.mockResolvedValue({ status: "error", error: "game is gone" });

        await expect(tauriGameCommands.makeMove("game", "e2e4")).resolves.toEqual({
            status: "error",
            error: "illegal move",
        });
        await expect(tauriGameCommands.takeBack("game", null)).resolves.toEqual({ status: "ok" });
        await expect(tauriGameCommands.resign("game", "black")).resolves.toEqual({
            status: "ok",
        });
        await expect(tauriGameCommands.abort("game")).resolves.toEqual({
            status: "error",
            error: "game is gone",
        });
    });

    it("preserves command promise rejections", async () => {
        const failure = new Error("invoke failed");
        commandMocks.takeBackGameMove.mockRejectedValue(failure);
        await expect(tauriGameCommands.takeBack("game", 4)).rejects.toBe(failure);
    });
});
