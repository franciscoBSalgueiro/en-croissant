import { describe, expect, it, vi } from "vitest";
import {
    type StartGameInput,
    type StartGamePort,
    type StartedGameState,
    startGame,
} from "../startGame";

const human = {
    type: "human" as const,
    name: "Alice",
    timeControl: { seconds: 180_000, increment: 2_000 },
};
const engine = {
    type: "engine" as const,
    name: "Stockfish",
    path: "/engines/stockfish",
    elo: 2800,
    go: { t: "Depth" as const, c: 18 },
    settings: [
        { name: "Threads", value: 4 },
        { name: "MultiPV", value: 3 },
        { name: "Hash", value: null },
    ],
};
const state: StartedGameState = {
    initialFen: "custom fen",
    moves: [{ uci: "e2e4", clock: BigInt(100_000) }],
    whiteTime: BigInt(100_000),
    blackTime: null,
    whitePlayer: "Alice",
    blackPlayer: "Stockfish",
};

function input(overrides: Partial<StartGameInput> = {}): StartGameInput {
    return {
        activeTabId: "tab-1",
        color: "white",
        first: human,
        second: engine,
        initialFen: "custom fen",
        initialMoves: ["e2e4"],
        openingBook: { enabled: true, path: "/books/openings.bin", maxPly: 0 },
        ...overrides,
    };
}

describe("startGame", () => {
    it("builds a typed request, starts the backend game, and returns presentation updates", async () => {
        const port: StartGamePort = { start: vi.fn().mockResolvedValue(state) };
        const result = await startGame(input(), port, {
            now: () => new Date("2024-05-06T07:08:09.000Z"),
        });

        expect(port.start).toHaveBeenCalledExactlyOnceWith("tab-1-game", {
            white: { type: "human", name: "Alice" },
            black: {
                type: "engine",
                name: "Stockfish",
                path: "/engines/stockfish",
                options: [
                    { name: "Threads", value: "4" },
                    { name: "Hash", value: "" },
                ],
                go: { t: "Depth", c: 18 },
            },
            whiteTimeControl: { initialTime: 180_000, increment: 2_000 },
            blackTimeControl: null,
            initialFen: "custom fen",
            initialMoves: ["e2e4"],
            openingBook: { path: "/books/openings.bin", maxPly: 1 },
        });
        expect(result).toMatchObject({
            gameId: "tab-1-game",
            tabName: "Alice vs. Stockfish",
            headers: {
                white: "Alice",
                black: "Stockfish",
                event: "Player vs Engine",
                site: "En Croissant",
                date: "2024.05.06",
                time: "07:08:09",
                orientation: "white",
                black_elo: 2800,
                white_time_control: "180+2",
                black_time_control: "-",
                fen: "custom fen",
            },
        });
        expect(Object.hasOwn(result.headers, "time_control")).toBe(true);
        const mergedHeaders = Object.assign({ time_control: "3+2" }, result.headers);
        expect(mergedHeaders.time_control).toBeUndefined();
    });

    it("assigns colors deterministically and disables an incomplete opening-book setting", async () => {
        const port: StartGamePort = { start: vi.fn().mockResolvedValue(state) };
        const result = await startGame(
            input({ color: "random", openingBook: { enabled: true, path: null, maxPly: 4 } }),
            port,
            { random: () => 0.75 },
        );

        expect(result.players).toEqual({ white: human, black: engine });
        expect(port.start).toHaveBeenCalledWith(
            "tab-1-game",
            expect.objectContaining({ openingBook: null }),
        );
    });

    it("rejects when the start-game port fails without fabricating a started state", async () => {
        const failure = new Error("backend unavailable");
        const port: StartGamePort = { start: vi.fn().mockRejectedValue(failure) };
        const onStarting = vi.fn();

        await expect(startGame(input(), port, { onStarting })).rejects.toBe(failure);
        expect(onStarting).toHaveBeenCalledExactlyOnceWith("tab-1-game", {
            white: human,
            black: engine,
        });
    });

    it("publishes assigned players before invoking the backend and reads header time afterward", async () => {
        const order: string[] = [];
        const port: StartGamePort = {
            start: vi.fn(async () => {
                order.push("backend");
                return state;
            }),
        };

        await startGame(input(), port, {
            onStarting: () => order.push("starting"),
            now: () => {
                order.push("clock");
                return new Date("2024-05-06T07:08:09.000Z");
            },
        });

        expect(order).toEqual(["starting", "backend", "clock"]);
    });
});
