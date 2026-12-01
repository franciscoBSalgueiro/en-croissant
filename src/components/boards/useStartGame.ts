import { useAtomValue, useSetAtom } from "jotai";
import { commands } from "@/bindings";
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
} from "@/state/atoms";
import type { TreeStore } from "@/state/store/tree";
import { unwrap } from "@/utils/unwrap";
import { appendBackendMoves, mainlineMoves } from "./gameMoves";
import { assignPlayers, gameConfig, startedGameHeaders } from "./gameSetup";
import { gameClocks } from "./useLiveGame";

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
        const players = assignPlayers(color, first, second);
        const id = `${activeTab}-game`;
        setPlayers(players);
        setGameId(id);

        const { root, setFen, appendMove, headers, setHeaders } = store.getState();
        const book = enabled && path ? { path, maxPly: Math.max(1, maxPly) } : null;
        const config = gameConfig(players, root.fen, mainlineMoves(root), book);
        try {
            const state = unwrap(await commands.startGame(id, config));
            setClocks(gameClocks(state));
            setGameState("playing");
            setFen(state.initialFen);
            appendBackendMoves(appendMove, state.moves);
            setHeaders({ ...headers, ...startedGameHeaders(players, state, new Date()) });
            const name = `${state.whitePlayer} vs. ${state.blackPlayer}`;
            setTabs((tabs) =>
                tabs.map((tab) => (tab.value === activeTab ? { ...tab, name } : tab)),
            );
        } catch (err) {
            console.error("Failed to start game:", err);
        }
    };
}
