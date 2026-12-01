import { beforeEach, describe, expect, it, vi } from "vitest";

const startGameCommand = vi.hoisted(() => vi.fn());

vi.mock("@/bindings", () => ({ commands: { startGame: startGameCommand } }));

import { CommandError } from "@/application/errors";
import type { StartGameConfig } from "@/application/game/startGame";
import { tauriStartGamePort } from "./startGame";

const config: StartGameConfig = {
    white: { type: "human", name: "White" },
    black: { type: "human", name: "Black" },
    whiteTimeControl: { initialTime: 180_000, increment: 2_000 },
    blackTimeControl: null,
    initialFen: null,
    initialMoves: ["e2e4"],
    openingBook: null,
};

beforeEach(() => vi.resetAllMocks());

describe("tauriStartGamePort", () => {
    it("maps the backend response to the application state", async () => {
        startGameCommand.mockResolvedValue({
            status: "ok",
            data: {
                initialFen: "fen",
                moves: [
                    {
                        uci: "e2e4",
                        clock: BigInt(100_000),
                        san: "e4",
                        fenAfter: "",
                        whiteTime: null,
                        blackTime: null,
                    },
                ],
                whiteTime: BigInt(90_000),
                blackTime: null,
                whitePlayer: "White",
                blackPlayer: "Black",
            },
        });

        await expect(tauriStartGamePort.start("tab-game", config)).resolves.toEqual({
            initialFen: "fen",
            moves: [{ uci: "e2e4", clock: BigInt(100_000) }],
            whiteTime: BigInt(90_000),
            blackTime: null,
            whitePlayer: "White",
            blackPlayer: "Black",
        });
        expect(startGameCommand).toHaveBeenCalledExactlyOnceWith("tab-game", config);
    });

    it("translates command failures to CommandError", async () => {
        startGameCommand.mockResolvedValue({ status: "error", error: "could not start" });

        await expect(tauriStartGamePort.start("tab-game", config)).rejects.toMatchObject({
            name: "CommandError",
            rawMessage: "could not start",
        } satisfies Partial<CommandError>);
    });
});
