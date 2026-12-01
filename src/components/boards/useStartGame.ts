import { useAtomValue, useSetAtom } from "jotai";
import { CommandError } from "@/application/errors";
import {
    startGame as startGameUseCase,
    type StartGameOpponent,
} from "@/application/game/startGame";
import { tauriStartGamePort } from "@/adapters/tauri/startGame";
import {
    activeTabAtom,
    currentGameIdAtom,
    currentGameStateAtom,
    currentPlayersAtom,
    gameInputColorAtom,
    gameOpeningBookEnabledAtom,
    gameOpeningBookMaxPlyAtom,
    gameOpeningBookPathAtom,
    gamePlayer1SettingsAtom,
    gamePlayer2SettingsAtom,
    tabsAtom,
    type OpponentSettings,
} from "@/state/atoms";
import type { TreeStore } from "@/state/store/tree";
import { reportCommandError } from "@/utils/unwrap";
import { appendBackendMoves, mainlineMoves } from "./gameMoves";
import { gameClocks } from "./useLiveGame";

function opponentSettings(settings: OpponentSettings): StartGameOpponent {
    if (settings.type === "human") {
        return { type: "human", name: settings.name, timeControl: settings.timeControl };
    }
    return {
        type: "engine",
        name: settings.engine?.name,
        path: settings.engine?.path,
        elo: settings.engine?.elo,
        settings: settings.engineSettings ?? settings.engine?.settings ?? [],
        go: settings.go,
        timeControl: settings.timeControl,
    };
}

export function useStartGame(
    store: TreeStore,
    setClocks: (clocks: ReturnType<typeof gameClocks>) => void,
) {
    const activeTab = useAtomValue(activeTabAtom);
    const color = useAtomValue(gameInputColorAtom);
    const first = useAtomValue(gamePlayer1SettingsAtom);
    const second = useAtomValue(gamePlayer2SettingsAtom);
    const enabled = useAtomValue(gameOpeningBookEnabledAtom);
    const path = useAtomValue(gameOpeningBookPathAtom);
    const maxPly = useAtomValue(gameOpeningBookMaxPlyAtom);
    const setPlayers = useSetAtom(currentPlayersAtom);
    const setGameId = useSetAtom(currentGameIdAtom);
    const setGameState = useSetAtom(currentGameStateAtom);
    const setTabs = useSetAtom(tabsAtom);

    return async function startGame() {
        const { root, setFen, appendMove, headers, setHeaders } = store.getState();
        const firstPlayer = opponentSettings(first);
        const secondPlayer = opponentSettings(second);
        try {
            const started = await startGameUseCase(
                {
                    activeTabId: activeTab,
                    color,
                    first: firstPlayer,
                    second: secondPlayer,
                    initialFen: root.fen,
                    initialMoves: mainlineMoves(root),
                    openingBook: { enabled, path, maxPly },
                },
                tauriStartGamePort,
                {
                    onStarting: (id, players) => {
                        setPlayers({
                            white: players.white === firstPlayer ? first : second,
                            black: players.black === firstPlayer ? first : second,
                        });
                        setGameId(id);
                    },
                },
            );
            setClocks(gameClocks(started.state));
            setGameState("playing");
            setFen(started.state.initialFen);
            appendBackendMoves(appendMove, started.state.moves);
            setHeaders({ ...headers, ...started.headers });
            setTabs((tabs) =>
                tabs.map((tab) =>
                    tab.value === activeTab ? { ...tab, name: started.tabName } : tab,
                ),
            );
        } catch (err) {
            if (err instanceof CommandError) {
                reportCommandError(err.rawMessage);
            }
            console.error("Failed to start game:", err);
        }
    };
}
