import { ActionIcon, Box, Button, Group, Paper, SegmentedControl, Stack } from "@mantine/core";
import { useToggle } from "@mantine/hooks";
import { IconFileText, IconPlus, IconX, IconZoomCheck } from "@tabler/icons-react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useCallback, useContext, useEffect, useState } from "react";
import { useStore } from "zustand";
import { tauriGameCommands } from "@/adapters/tauri/gameCommands";
import { getGameEngineLogs, type EngineLog } from "@/adapters/tauri/engineCompatibility";
import {
  activeTabAtom,
  currentGameIdAtom,
  currentGameStateAtom,
  currentPlayersAtom,
  tabsAtom,
} from "@/state/atoms";
import EngineLogsView from "../common/EngineLogsView";
import GameInfo from "../common/GameInfo";
import { TreeStateContext } from "../common/TreeStateContext";
import GameSetupPanel from "./GameSetupPanel";

type Color = "white" | "black";

function GameLogs({
  color,
  setColor,
  close,
}: {
  color: Color;
  setColor: (color: Color) => void;
  close: () => void;
}) {
  const gameId = useAtomValue(currentGameIdAtom);
  const players = useAtomValue(currentPlayersAtom);
  const [logs, setLogs] = useState<EngineLog[]>([]);
  const whiteEngine = players.white.type === "engine";
  const blackEngine = players.black.type === "engine";
  const logColor = whiteEngine === blackEngine ? color : whiteEngine ? "white" : "black";
  const fetchLogs = useCallback(() => {
    if (gameId && (whiteEngine || blackEngine)) return getGameEngineLogs(gameId, logColor);
  }, [gameId, whiteEngine, blackEngine, logColor]);

  async function refresh() {
    const result = await fetchLogs();
    if (result?.status === "ok") setLogs(result.data);
  }

  useEffect(() => {
    let active = true;
    fetchLogs()?.then((result) => {
      if (active && result.status === "ok") setLogs(result.data);
    });
    return () => {
      active = false;
    };
  }, [fetchLogs]);

  return (
    <EngineLogsView
      logs={logs}
      onRefresh={refresh}
      additionalControls={
        <>
          {whiteEngine && blackEngine ? (
            <SegmentedControl
              value={color}
              onChange={(value) => setColor(value as Color)}
              data={[
                { value: "white", label: "White" },
                { value: "black", label: "Black" },
              ]}
            />
          ) : (
            <div />
          )}
          <ActionIcon flex={0} onClick={close}>
            <IconX size="1.2rem" />
          </ActionIcon>
        </>
      }
    />
  );
}

function useGameActions(turn: Color | undefined, resetClocks: () => void) {
  const store = useContext(TreeStateContext)!;
  const [gameId, setGameId] = useAtom(currentGameIdAtom);
  const setGameState = useSetAtom(currentGameStateAtom);
  const players = useAtomValue(currentPlayersAtom);
  const activeTab = useAtomValue(activeTabAtom);
  const setTabs = useSetAtom(tabsAtom);

  async function abort() {
    if (!gameId) return;
    await tauriGameCommands.abort(gameId);
    setGameState("gameOver");
    store.getState().setResult("*");
  }

  async function resign() {
    if (!gameId) return;
    const color =
      players.white.type !== players.black.type
        ? players.white.type === "human"
          ? "white"
          : "black"
        : (turn ?? "black");
    await tauriGameCommands.resign(gameId, color);
  }

  function newGame() {
    setGameId(null);
    setGameState("settingUp");
    resetClocks();
    store.getState().reset();
  }

  function analyze() {
    setTabs((tabs) =>
      tabs.map((tab) => (tab.value === activeTab ? { ...tab, type: "analysis" } : tab)),
    );
  }

  return { abort, resign, newGame, analyze };
}

function GameSummary({
  turn,
  resetClocks,
  openLogs,
}: {
  turn: Color | undefined;
  resetClocks: () => void;
  openLogs: () => void;
}) {
  const store = useContext(TreeStateContext)!;
  const headers = useStore(store, (s) => s.headers);
  const gameState = useAtomValue(currentGameStateAtom);
  const players = useAtomValue(currentPlayersAtom);
  const whiteEngine = players.white.type === "engine";
  const blackEngine = players.black.type === "engine";
  const bothEngines = whiteEngine && blackEngine;
  const actions = useGameActions(turn, resetClocks);

  return (
    <Stack h="100%">
      <Box flex={1}>
        <GameInfo headers={headers} />
      </Box>
      <Group grow>
        {gameState === "playing" && (
          <Button
            variant="default"
            color="red"
            onClick={bothEngines ? actions.abort : actions.resign}
            leftSection={<IconX />}
          >
            {bothEngines ? "Abort" : "Resign"}
          </Button>
        )}
        {gameState === "gameOver" && (
          <Button variant="default" onClick={actions.newGame} leftSection={<IconPlus />}>
            New Game
          </Button>
        )}
        <Button variant="default" onClick={actions.analyze} leftSection={<IconZoomCheck />}>
          Analyze
        </Button>
        {(whiteEngine || blackEngine) && (
          <Button variant="default" onClick={openLogs} leftSection={<IconFileText size="1rem" />}>
            Engine Logs
          </Button>
        )}
      </Group>
    </Stack>
  );
}

type Props = {
  startGame: () => void;
  invalidPosition: boolean;
  turn: Color | undefined;
  resetClocks: () => void;
};

export default function GameSidePanel({ startGame, invalidPosition, turn, resetClocks }: Props) {
  const gameState = useAtomValue(currentGameStateAtom);
  const [logsOpened, toggleLogs] = useToggle();
  const [logsColor, setLogsColor] = useState<Color>("white");

  return (
    <Paper withBorder shadow="sm" p="md" h="100%">
      {logsOpened ? (
        <GameLogs color={logsColor} setColor={setLogsColor} close={() => toggleLogs(false)} />
      ) : gameState === "settingUp" ? (
        <GameSetupPanel startGame={startGame} invalidPosition={invalidPosition} />
      ) : (
        <GameSummary turn={turn} resetClocks={resetClocks} openLogs={() => toggleLogs(true)} />
      )}
    </Paper>
  );
}
