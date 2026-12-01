import { commands, events } from "@/bindings";
import type {
    LiveGameEventsPort,
    LiveGameMove,
    LiveGameMoveUpdate,
    LiveGameResult,
    LiveGameSnapshot,
} from "@/application/game/liveGame";

const move = ({ uci, clock }: { uci: string; clock: bigint | null }): LiveGameMove => ({
    uci,
    clock,
});

const result = (value: { type: "whiteWins" | "blackWins" | "draw" }): LiveGameResult => ({
    type: value.type,
});

export const tauriLiveGameEvents: LiveGameEventsPort = {
    onMove(listener) {
        return events.gameMoveEvent.listen(({ payload }) => {
            const update: LiveGameMoveUpdate = {
                gameId: payload.gameId,
                moves: payload.moves.map(move),
                whiteTime: payload.whiteTime,
                blackTime: payload.blackTime,
            };
            listener(update);
        });
    },
    onClock(listener) {
        return events.clockUpdateEvent.listen(({ payload }) => listener(payload));
    },
    onGameOver(listener) {
        return events.gameOverEvent.listen(({ payload }) =>
            listener({
                gameId: payload.gameId,
                moves: payload.moves.map(move),
                result: result(payload.result),
            }),
        );
    },
    async readSnapshot(gameId) {
        const response = await commands.getGameState(gameId);
        if (response.status === "error") return { ok: false, error: response.error };

        const data = response.data;
        const snapshot: LiveGameSnapshot = {
            moves: data.moves.map(move),
            whiteTime: data.whiteTime,
            blackTime: data.blackTime,
            status:
                data.status === "playing"
                    ? "playing"
                    : { finished: { result: result(data.status.finished.result) } },
        };
        return { ok: true, snapshot };
    },
};
