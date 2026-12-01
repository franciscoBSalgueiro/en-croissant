import { useAtom, useAtomValue } from "jotai";
import { type RefObject, useEffect, useState } from "react";
import { startLiveGame } from "@/application/game/liveGame";
import { tauriLiveGameEvents } from "@/adapters/tauri/liveGameEvents";
import { browserTimerPort } from "@/adapters/browser/timers";
import type { ChessgroundRef } from "@/chessground/Chessground";
import { currentGameIdAtom, currentGameStateAtom } from "@/state/atoms";
import type { TreeStore } from "@/state/store/tree";
import { syncGameMoves } from "./gameMoves";

type ClockTimes = { whiteTime: bigint | null; blackTime: bigint | null };

export function gameClocks({ whiteTime, blackTime }: ClockTimes) {
    return {
        whiteTime: whiteTime === null ? null : Number(whiteTime),
        blackTime: blackTime === null ? null : Number(blackTime),
    };
}

export function useLiveGame(store: TreeStore, cgRef: RefObject<ChessgroundRef | null>) {
    const gameId = useAtomValue(currentGameIdAtom);
    const [gameState, setGameState] = useAtom(currentGameStateAtom);
    const [clocks, setClocks] = useState(gameClocks({ whiteTime: null, blackTime: null }));

    useEffect(() => {
        if (gameState !== "playing" || !gameId) return;

        const dispose = startLiveGame(gameId, {
            events: tauriLiveGameEvents,
            timers: browserTimerPort,
            callbacks: {
                updateClocks: (times) => setClocks(gameClocks(times)),
                syncMoves: (moves) => syncGameMoves(store, moves),
                playPremove: () => cgRef.current?.playPremove(),
                finish: (outcome) => {
                    setGameState("gameOver");
                    if (outcome) store.getState().setResult(outcome);
                },
            },
        });
        return () => {
            void dispose();
        };
    }, [gameId, gameState, setGameState, store, cgRef]);

    return { ...clocks, setClocks };
}
