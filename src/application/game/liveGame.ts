export type GameOutcome = "1-0" | "0-1" | "1/2-1/2";

export type LiveGameResult = { type: "whiteWins" } | { type: "blackWins" } | { type: "draw" };

export type LiveGameMove = { uci: string; clock: bigint | null };

export type LiveGameClockTimes = { whiteTime: bigint | null; blackTime: bigint | null };

export type LiveGameMoveUpdate = LiveGameClockTimes & {
    gameId: string;
    moves: LiveGameMove[];
};

export type LiveGameSnapshot = LiveGameClockTimes & {
    moves: LiveGameMove[];
    status: "playing" | { finished: { result: LiveGameResult } };
};

export type LiveGameSnapshotResult =
    | { ok: true; snapshot: LiveGameSnapshot }
    | { ok: false; error: unknown };

export interface LiveGameEventsPort {
    onMove(listener: (update: LiveGameMoveUpdate) => void): Promise<() => void>;
    onClock(
        listener: (event: LiveGameClockTimes & { gameId: string }) => void,
    ): Promise<() => void>;
    onGameOver(
        listener: (event: {
            gameId: string;
            moves: LiveGameMove[];
            result: LiveGameResult;
        }) => void,
    ): Promise<() => void>;
    readSnapshot(gameId: string): Promise<LiveGameSnapshotResult>;
}

export interface LiveGameTimerPort {
    set(delayMs: number, callback: () => void): unknown;
    clear(handle: unknown): void;
}

export interface LiveGameCallbacks {
    syncMoves(moves: LiveGameMove[]): void;
    updateClocks(times: LiveGameClockTimes): void;
    playPremove(): void;
    finish(outcome?: GameOutcome): void;
}

export interface LiveGameDependencies {
    events: LiveGameEventsPort;
    timers: LiveGameTimerPort;
    callbacks: LiveGameCallbacks;
}

const MOVE_THROTTLE_MS = 150;

export function gameResultOutcome(result: LiveGameResult): GameOutcome {
    if (result.type === "whiteWins") return "1-0";
    if (result.type === "blackWins") return "0-1";
    return "1/2-1/2";
}

export function startLiveGame(gameId: string, deps: LiveGameDependencies): () => Promise<void> {
    let active = true;
    let pendingMove: LiveGameMoveUpdate | undefined;
    let moveTimer: unknown;
    let premoveTimer: unknown;

    const cancelBatch = () => {
        deps.timers.clear(moveTimer);
        deps.timers.clear(premoveTimer);
        moveTimer = undefined;
        premoveTimer = undefined;
        pendingMove = undefined;
    };

    const flush = () => {
        if (!pendingMove || !active) return;
        deps.callbacks.syncMoves(pendingMove.moves);
        deps.callbacks.updateClocks(pendingMove);
        pendingMove = undefined;
        moveTimer = undefined;
        premoveTimer = deps.timers.set(0, deps.callbacks.playPremove);
    };

    const moveListener = deps.events.onMove((update) => {
        if (!active || update.gameId !== gameId) return;
        pendingMove = update;
        moveTimer ??= deps.timers.set(MOVE_THROTTLE_MS, flush);
    });
    const clockListener = deps.events.onClock((times) => {
        if (active && times.gameId === gameId) deps.callbacks.updateClocks(times);
    });
    const gameOverListener = deps.events.onGameOver((event) => {
        if (!active || event.gameId !== gameId) return;
        cancelBatch();
        deps.callbacks.syncMoves(event.moves);
        deps.callbacks.finish(gameResultOutcome(event.result));
    });

    void deps.events.readSnapshot(gameId).then((result) => {
        if (!active || !result.ok) return;
        deps.callbacks.syncMoves(result.snapshot.moves);
        deps.callbacks.updateClocks({
            whiteTime: result.snapshot.whiteTime,
            blackTime: result.snapshot.blackTime,
        });
        if (result.snapshot.status === "playing") return;
        deps.callbacks.finish(gameResultOutcome(result.snapshot.status.finished.result));
    });

    return async () => {
        if (!active) return;
        active = false;
        cancelBatch();
        await Promise.allSettled([
            moveListener.then((remove) => remove()),
            clockListener.then((remove) => remove()),
            gameOverListener.then((remove) => remove()),
        ]);
    };
}
