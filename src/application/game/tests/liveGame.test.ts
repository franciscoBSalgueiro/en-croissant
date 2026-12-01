import { describe, expect, it, vi } from "vitest";
import {
    type LiveGameCallbacks,
    type LiveGameClockTimes,
    type LiveGameDependencies,
    type LiveGameEventsPort,
    type LiveGameMove,
    type LiveGameMoveUpdate,
    type LiveGameSnapshotResult,
    startLiveGame,
} from "../liveGame";

type Listener<T> = (event: T) => void;

function makeEvents(
    snapshot: LiveGameSnapshotResult = {
        ok: true,
        snapshot: {
            moves: [],
            whiteTime: BigInt(60_000),
            blackTime: null,
            status: "playing",
        },
    },
) {
    const moves: Listener<LiveGameMoveUpdate>[] = [];
    const clocks: Listener<LiveGameClockTimes & { gameId: string }>[] = [];
    const gameOvers: Array<
        Listener<{
            gameId: string;
            moves: LiveGameMove[];
            result: { type: "whiteWins" | "blackWins" | "draw" };
        }>
    > = [];
    const removers = [vi.fn(), vi.fn(), vi.fn()];
    const events: LiveGameEventsPort = {
        onMove: vi.fn((listener) => {
            moves.push(listener);
            return Promise.resolve(removers[0]);
        }),
        onClock: vi.fn((listener) => {
            clocks.push(listener);
            return Promise.resolve(removers[1]);
        }),
        onGameOver: vi.fn((listener) => {
            gameOvers.push(listener);
            return Promise.resolve(removers[2]);
        }),
        readSnapshot: vi.fn().mockResolvedValue(snapshot),
    };
    return { events, moves, clocks, gameOvers, removers };
}

function makeTimers() {
    let next = 0;
    let time = 0;
    const pending = new Map<number, { at: number; callback: () => void }>();
    return {
        port: {
            set: vi.fn((delay: number, callback: () => void) => {
                const id = ++next;
                pending.set(id, { at: time + delay, callback });
                return id;
            }),
            clear: vi.fn((handle: unknown) => {
                if (typeof handle === "number") pending.delete(handle);
            }),
        },
        advance(ms: number) {
            time += ms;
            while (true) {
                const due = [...pending.entries()]
                    .filter(([, timer]) => timer.at <= time)
                    .sort((a, b) => a[1].at - b[1].at)[0];
                if (!due) return;
                pending.delete(due[0]);
                due[1].callback();
            }
        },
        pendingCount: () => pending.size,
    };
}

function makeCallbacks(): LiveGameCallbacks {
    return {
        syncMoves: vi.fn(),
        updateClocks: vi.fn(),
        playPremove: vi.fn(),
        finish: vi.fn(),
    };
}

function setup(snapshot?: LiveGameSnapshotResult) {
    const events = makeEvents(snapshot);
    const timers = makeTimers();
    const callbacks = makeCallbacks();
    const deps: LiveGameDependencies = { events: events.events, timers: timers.port, callbacks };
    const dispose = startLiveGame("game-1", deps);
    return { ...events, timers, callbacks, dispose };
}

const move = (uci: string): LiveGameMove => ({ uci, clock: BigInt(30_000) });

describe("startLiveGame", () => {
    it("restores a playing snapshot by syncing its moves and clocks without finishing", async () => {
        const { callbacks, events } = setup({
            ok: true,
            snapshot: {
                moves: [move("e2e4")],
                whiteTime: BigInt(42_000),
                blackTime: BigInt(38_000),
                status: "playing",
            },
        });
        await Promise.resolve();

        expect(events.readSnapshot).toHaveBeenCalledExactlyOnceWith("game-1");
        expect(callbacks.syncMoves).toHaveBeenCalledExactlyOnceWith([move("e2e4")]);
        expect(callbacks.updateClocks).toHaveBeenCalledExactlyOnceWith({
            whiteTime: BigInt(42_000),
            blackTime: BigInt(38_000),
        });
        expect(callbacks.finish).not.toHaveBeenCalled();
    });

    it("keeps the most recent matching move update and plays a premove after the throttle", async () => {
        const { moves, callbacks, timers } = setup();
        await Promise.resolve();
        moves[0]({
            gameId: "another-game",
            moves: [move("a2a3")],
            whiteTime: null,
            blackTime: null,
        });
        moves[0]({
            gameId: "game-1",
            moves: [move("e2e4")],
            whiteTime: BigInt(50_000),
            blackTime: BigInt(55_000),
        });
        moves[0]({
            gameId: "game-1",
            moves: [move("e2e4"), move("e7e5")],
            whiteTime: BigInt(49_000),
            blackTime: BigInt(55_000),
        });

        timers.advance(149);
        expect(callbacks.syncMoves).toHaveBeenCalledTimes(1); // startup snapshot only
        timers.advance(1);
        expect(callbacks.syncMoves).toHaveBeenLastCalledWith([move("e2e4"), move("e7e5")]);
        expect(callbacks.updateClocks).toHaveBeenLastCalledWith({
            gameId: "game-1",
            moves: [move("e2e4"), move("e7e5")],
            whiteTime: BigInt(49_000),
            blackTime: BigInt(55_000),
        });
        expect(callbacks.playPremove).toHaveBeenCalledOnce();
    });

    it("cancels a pending move batch on game over and applies final moves and outcome immediately", async () => {
        const { moves, gameOvers, callbacks, timers } = setup();
        await Promise.resolve();
        moves[0]({
            gameId: "game-1",
            moves: [move("e2e4")],
            whiteTime: null,
            blackTime: null,
        });
        gameOvers[0]({
            gameId: "game-1",
            moves: [move("e2e4"), move("e7e5")],
            result: { type: "blackWins" },
        });

        expect(callbacks.syncMoves).toHaveBeenLastCalledWith([move("e2e4"), move("e7e5")]);
        expect(callbacks.finish).toHaveBeenCalledExactlyOnceWith("0-1");
        timers.advance(150);
        expect(callbacks.playPremove).not.toHaveBeenCalled();
        expect(callbacks.syncMoves).toHaveBeenCalledTimes(2); // snapshot and final event
    });

    it("unlistens and cancels pending callbacks when disposed", async () => {
        const { moves, removers, callbacks, timers, dispose } = setup();
        moves[0]({
            gameId: "game-1",
            moves: [move("e2e4")],
            whiteTime: null,
            blackTime: null,
        });
        await dispose();
        timers.advance(1_000);

        expect(removers.every((remove) => remove.mock.calls.length === 1)).toBe(true);
        expect(callbacks.syncMoves).not.toHaveBeenCalled();
        expect(callbacks.playPremove).not.toHaveBeenCalled();
        expect(timers.pendingCount()).toBe(0);
    });

    it("removes every resolved listener even when one registration rejects", async () => {
        const { events, removers } = makeEvents();
        events.onMove = vi.fn().mockRejectedValue(new Error("move listener unavailable"));
        const dispose = startLiveGame("game-1", {
            events,
            timers: makeTimers().port,
            callbacks: makeCallbacks(),
        });

        await expect(dispose()).resolves.toBeUndefined();
        expect(removers[0]).not.toHaveBeenCalled();
        expect(removers[1]).toHaveBeenCalledOnce();
        expect(removers[2]).toHaveBeenCalledOnce();
    });
});
