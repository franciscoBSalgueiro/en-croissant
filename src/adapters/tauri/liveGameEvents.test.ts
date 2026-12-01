import { beforeEach, describe, expect, it, vi } from "vitest";

const eventsMock = vi.hoisted(() => ({
    move: undefined as ((event: { payload: any }) => void) | undefined,
    clock: undefined as ((event: { payload: any }) => void) | undefined,
    gameOver: undefined as ((event: { payload: any }) => void) | undefined,
    getGameState: vi.fn(),
}));

vi.mock("@/bindings", () => ({
    commands: { getGameState: eventsMock.getGameState },
    events: {
        gameMoveEvent: {
            listen: vi.fn((listener) => {
                eventsMock.move = listener;
                return Promise.resolve(vi.fn());
            }),
        },
        clockUpdateEvent: {
            listen: vi.fn((listener) => {
                eventsMock.clock = listener;
                return Promise.resolve(vi.fn());
            }),
        },
        gameOverEvent: {
            listen: vi.fn((listener) => {
                eventsMock.gameOver = listener;
                return Promise.resolve(vi.fn());
            }),
        },
    },
}));

import { tauriLiveGameEvents } from "./liveGameEvents";

describe("tauriLiveGameEvents", () => {
    beforeEach(() => {
        eventsMock.move = undefined;
        eventsMock.clock = undefined;
        eventsMock.gameOver = undefined;
        vi.resetAllMocks();
    });

    it("maps backend events to application moves, clocks, and result variants", async () => {
        const move = vi.fn();
        const clock = vi.fn();
        const gameOver = vi.fn();
        await tauriLiveGameEvents.onMove(move);
        await tauriLiveGameEvents.onClock(clock);
        await tauriLiveGameEvents.onGameOver(gameOver);

        eventsMock.move!({
            payload: {
                gameId: "game-1",
                moves: [
                    {
                        uci: "e2e4",
                        clock: BigInt(30_000),
                        san: "e4",
                        fenAfter: "",
                        whiteTime: null,
                        blackTime: null,
                    },
                ],
                fen: "ignored by the app",
                whiteTime: BigInt(40_000),
                blackTime: null,
            },
        });
        eventsMock.clock!({
            payload: { gameId: "game-1", whiteTime: BigInt(39_000), blackTime: null },
        });
        eventsMock.gameOver!({
            payload: {
                gameId: "game-1",
                moves: [
                    {
                        uci: "e2e4",
                        clock: null,
                        san: "e4",
                        fenAfter: "",
                        whiteTime: null,
                        blackTime: null,
                    },
                ],
                result: { type: "whiteWins", reason: "checkmate" },
            },
        });

        expect(move).toHaveBeenCalledWith({
            gameId: "game-1",
            moves: [{ uci: "e2e4", clock: BigInt(30_000) }],
            whiteTime: BigInt(40_000),
            blackTime: null,
        });
        expect(clock).toHaveBeenCalledWith({
            gameId: "game-1",
            whiteTime: BigInt(39_000),
            blackTime: null,
        });
        expect(gameOver).toHaveBeenCalledWith({
            gameId: "game-1",
            moves: [{ uci: "e2e4", clock: null }],
            result: { type: "whiteWins" },
        });
    });

    it("maps both successful and failed game-state commands", async () => {
        eventsMock.getGameState.mockResolvedValue({
            status: "ok",
            data: {
                gameId: "game-1",
                status: { finished: { result: { type: "draw", reason: "agreement" } } },
                initialFen: "",
                moves: [
                    {
                        uci: "e2e4",
                        clock: null,
                        san: "e4",
                        fenAfter: "",
                        whiteTime: null,
                        blackTime: null,
                    },
                ],
                currentFen: "",
                ply: 1,
                turn: "black",
                whiteTime: BigInt(10_000),
                blackTime: BigInt(12_000),
                whitePlayer: "White",
                blackPlayer: "Black",
            },
        });
        await expect(tauriLiveGameEvents.readSnapshot("game-1")).resolves.toEqual({
            ok: true,
            snapshot: {
                moves: [{ uci: "e2e4", clock: null }],
                whiteTime: BigInt(10_000),
                blackTime: BigInt(12_000),
                status: { finished: { result: { type: "draw" } } },
            },
        });

        eventsMock.getGameState.mockResolvedValue({ status: "error", error: "gone" });
        await expect(tauriLiveGameEvents.readSnapshot("missing")).resolves.toEqual({
            ok: false,
            error: "gone",
        });
    });
});
