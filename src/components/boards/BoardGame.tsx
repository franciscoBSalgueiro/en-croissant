import { Portal } from "@mantine/core";
import { useToggle } from "@mantine/hooks";
import type { Piece } from "chessops";
import { useAtomValue } from "jotai";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { tauriGameCommands } from "@/adapters/tauri/gameCommands";
import type { ChessgroundRef } from "@/chessground/Chessground";
import {
  currentGameIdAtom,
  currentGameStateAtom,
  currentPlayersAtom,
  flipBoardAfterMoveAtom,
} from "@/state/atoms";
import { positionFromFen } from "@/utils/chessops";
import { TreeStateContext } from "../common/TreeStateContext";
import Board from "./Board";
import GameBoardControls from "./GameBoardControls";
import GameSidePanel from "./GameSidePanel";
import { useLiveGame } from "./useLiveGame";
import { useStartGame } from "./useStartGame";

function useGamePosition() {
  const store = useContext(TreeStateContext)!;
  const root = useStore(store, (s) => s.root);
  return useMemo(() => {
    let node = root;
    while (node.children.length > 0) node = node.children[0];
    return positionFromFen(node.fen);
  }, [root]);
}

function useAutoFlip(turn: "white" | "black" | undefined, playing: boolean, bothHuman: boolean) {
  const store = useContext(TreeStateContext)!;
  const autoFlip = useAtomValue(flipBoardAfterMoveAtom);
  const orientation = useStore(store, (s) => s.headers.orientation);
  useEffect(() => {
    if (!playing || !bothHuman || !autoFlip || !turn || orientation === turn) return;
    const { headers, setHeaders } = store.getState();
    setHeaders({ ...headers, orientation: turn });
  }, [store, autoFlip, orientation, turn, playing, bothHuman]);
}

function movableColor(whiteHuman: boolean, blackHuman: boolean) {
  if (whiteHuman && blackHuman) return "turn";
  if (whiteHuman) return "white";
  if (blackHuman) return "black";
  return "none";
}

function useHumanMove(playing: boolean) {
  const gameId = useAtomValue(currentGameIdAtom);
  return useCallback(
    async (uci: string) => {
      if (!gameId || !playing) return;
      try {
        await tauriGameCommands.makeMove(gameId, uci);
      } catch (err) {
        console.error("Failed to make move:", err);
      }
    },
    [gameId, playing],
  );
}

export default function BoardGame() {
  const store = useContext(TreeStateContext)!;
  const gameState = useAtomValue(currentGameStateAtom);
  const players = useAtomValue(currentPlayersAtom);
  const [editingMode, toggleEditingMode] = useToggle();
  const [selectedPiece, setSelectedPiece] = useState<Piece | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const cgRef = useRef<ChessgroundRef>(null);
  const { whiteTime, blackTime, setClocks } = useLiveGame(store, cgRef);
  const startGame = useStartGame(store, setClocks);
  const [position, error] = useGamePosition();
  const playing = gameState === "playing";
  const settingUp = gameState === "settingUp";
  const editing = settingUp && editingMode;
  const whiteHuman = players.white.type === "human";
  const blackHuman = players.black.type === "human";
  useAutoFlip(position?.turn, playing, whiteHuman && blackHuman);
  const onMove = useHumanMove(playing);

  function resetClocks() {
    setClocks({ whiteTime: null, blackTime: null });
  }

  return (
    <>
      <Portal target="#left" style={{ height: "100%" }}>
        <Board
          editingMode={editing}
          viewOnly={!playing && !editingMode}
          disableVariations
          boardRef={boardRef}
          movable={editing ? "none" : movableColor(whiteHuman, blackHuman)}
          whiteTime={playing ? (whiteTime ?? undefined) : undefined}
          blackTime={playing ? (blackTime ?? undefined) : undefined}
          onMove={onMove}
          selectedPiece={selectedPiece}
          cgRef={cgRef}
          enablePremoves={playing && whiteHuman !== blackHuman}
        />
      </Portal>
      <Portal target="#topRight" style={{ height: "100%", overflow: "hidden" }}>
        <GameSidePanel
          startGame={startGame}
          invalidPosition={error !== null}
          turn={position?.turn}
          resetClocks={resetClocks}
        />
      </Portal>
      <Portal target="#bottomRight" style={{ height: "100%" }}>
        <GameBoardControls
          boardRef={boardRef}
          editing={editing}
          allowEditing={settingUp}
          toggleEditingMode={toggleEditingMode}
          selectedPiece={selectedPiece}
          setSelectedPiece={setSelectedPiece}
        />
      </Portal>
    </>
  );
}
