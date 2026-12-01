import { commands } from "@/bindings";
import type { GameCommandsPort, GameCommandResult } from "@/application/game/gameCommands";

const commandStatus = (
    result: { status: "ok" } | { status: "error"; error: string },
): GameCommandResult =>
    result.status === "ok" ? { status: "ok" } : { status: "error", error: result.error };

export const tauriGameCommands: GameCommandsPort = {
    async makeMove(gameId, uci) {
        return commandStatus(await commands.makeGameMove(gameId, uci));
    },
    async takeBack(gameId, ply) {
        return commandStatus(await commands.takeBackGameMove(gameId, ply));
    },
    async resign(gameId, color) {
        return commandStatus(await commands.resignGame(gameId, color));
    },
    async abort(gameId) {
        return commandStatus(await commands.abortGame(gameId));
    },
};
