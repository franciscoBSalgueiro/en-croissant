import { useAtom, useAtomValue } from "jotai";
import { type RefObject, useEffect, useState } from "react";
import { commands, events, type GameResult } from "@/bindings";
import type { ChessgroundRef } from "@/chessground/Chessground";
import { currentGameIdAtom, currentGameStateAtom } from "@/state/atoms";
import type { TreeStore } from "@/state/store/tree";
import { syncGameMoves } from "./gameMoves";

const THROTTLE_MS = 150;

type ClockTimes = { whiteTime: bigint | null; blackTime: bigint | null };

export function gameClocks({ whiteTime, blackTime }: ClockTimes) {
    return {
        whiteTime: whiteTime === null ? null : Number(whiteTime),
        blackTime: blackTime === null ? null : Number(blackTime),
    };
}

function gameResultToOutcome(result: GameResult) {
    if (result.type === "whiteWins") return "1-0";
    if (result.type === "blackWins") return "0-1";
    return "1/2-1/2";
}

export function useLiveGame(store: TreeStore, cgRef: RefObject<ChessgroundRef | null>) {
    const gameId = useAtomValue(currentGameIdAtom);
    const [gameState, setGameState] = useAtom(currentGameStateAtom);
    const [clocks, setClocks] = useState(gameClocks({ whiteTime: null, blackTime: null }));

    useEffect(() => {
        if (gameState !== "playing" || !gameId) return;

        return subscribeToGame(gameId, {
            updateClocks: (times) => setClocks(gameClocks(times)),
            syncMoves: (moves) => syncGameMoves(store, moves),
            playPremove: () => cgRef.current?.playPremove(),
            finish: (result) => {
                setGameState("gameOver");
                if (result) store.getState().setResult(gameResultToOutcome(result));
            },
        });
    }, [gameId, gameState, setGameState, store, cgRef]);

    return { ...clocks, setClocks };
}

type GameCallbacks = {
    updateClocks: (times: ClockTimes) => void;
    syncMoves: (moves: Parameters<typeof syncGameMoves>[1]) => void;
    playPremove: () => void;
    finish: (result?: GameResult) => void;
};

function subscribeToGame(gameId: string, callbacks: GameCallbacks) {
    const batch = batchGameMoves(callbacks);
    const unlistenMove = events.gameMoveEvent.listen(({ payload }) => {
        if (payload.gameId === gameId) batch.schedule(payload);
    });
    const unlistenClock = events.clockUpdateEvent.listen(({ payload }) => {
        if (payload.gameId === gameId) callbacks.updateClocks(payload);
    });
    const unlistenGameOver = events.gameOverEvent.listen(({ payload }) => {
        if (payload.gameId !== gameId) return;
        batch.cancel();
        callbacks.syncMoves(payload.moves);
        callbacks.finish(payload.result);
    });
    let active = true;
    commands.getGameState(gameId).then((result) => {
        if (active && result.status === "ok") applyGameSnapshot(result.data, callbacks);
    });

    return () => {
        active = false;
        batch.cancel();
        unlistenMove.then((f) => f());
        unlistenClock.then((f) => f());
        unlistenGameOver.then((f) => f());
    };
}

type GameSnapshot = Extract<
    Awaited<ReturnType<typeof commands.getGameState>>,
    { status: "ok" }
>["data"];

function applyGameSnapshot(state: GameSnapshot, callbacks: GameCallbacks) {
    callbacks.syncMoves(state.moves);
    callbacks.updateClocks(state);
    if (state.status === "playing") return;
    callbacks.finish(
        typeof state.status === "object" && "finished" in state.status
            ? state.status.finished.result
            : undefined,
    );
}

function batchGameMoves(callbacks: GameCallbacks) {
    type MoveUpdate = ClockTimes & { moves: Parameters<typeof syncGameMoves>[1] };
    let pending: MoveUpdate | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let premoveTimer: ReturnType<typeof setTimeout> | undefined;

    function flush() {
        if (!pending) return;
        callbacks.syncMoves(pending.moves);
        callbacks.updateClocks(pending);
        pending = undefined;
        timer = undefined;
        premoveTimer = setTimeout(callbacks.playPremove, 0);
    }

    return {
        schedule(update: MoveUpdate) {
            pending = update;
            timer ??= setTimeout(flush, THROTTLE_MS);
        },
        cancel() {
            clearTimeout(timer);
            clearTimeout(premoveTimer);
            pending = undefined;
            timer = undefined;
        },
    };
}
