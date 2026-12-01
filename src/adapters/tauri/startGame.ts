import { commands, type GameConfig } from "@/bindings";
import type {
    StartGameConfig,
    StartGamePort,
    StartedGameState,
} from "@/application/game/startGame";
import { commandData } from "./commandResult";

function tauriConfig(config: StartGameConfig): GameConfig {
    // The existing command payload uses JSON numbers for time settings, though the generated Rust type says bigint.
    return config as unknown as GameConfig;
}

export const tauriStartGamePort: StartGamePort = {
    async start(gameId, config): Promise<StartedGameState> {
        const state = commandData(await commands.startGame(gameId, tauriConfig(config)));
        return {
            initialFen: state.initialFen,
            moves: state.moves.map(({ uci, clock }) => ({ uci, clock })),
            whiteTime: state.whiteTime,
            blackTime: state.blackTime,
            whitePlayer: state.whitePlayer,
            blackPlayer: state.blackPlayer,
        };
    },
};
