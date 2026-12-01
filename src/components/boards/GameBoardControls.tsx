import { Stack } from "@mantine/core";
import type { Piece } from "chessops";
import { useAtomValue } from "jotai";
import type { RefObject } from "react";
import { tauriGameCommands } from "@/adapters/tauri/gameCommands";
import { currentGameIdAtom, currentGameStateAtom, currentPlayersAtom } from "@/state/atoms";
import GameNotation from "../common/GameNotation";
import MoveControls from "../common/MoveControls";
import BoardControls from "./BoardControls";
import EditingCard from "./EditingCard";

type Props = {
  boardRef: RefObject<HTMLDivElement | null>;
  editing: boolean;
  allowEditing: boolean;
  toggleEditingMode: (editing?: boolean) => void;
  selectedPiece: Piece | null;
  setSelectedPiece: (piece: Piece | null) => void;
};

export default function GameBoardControls({
  boardRef,
  editing,
  allowEditing,
  toggleEditingMode,
  selectedPiece,
  setSelectedPiece,
}: Props) {
  const gameId = useAtomValue(currentGameIdAtom);
  const gameState = useAtomValue(currentGameStateAtom);
  const players = useAtomValue(currentPlayersAtom);

  async function takeBack() {
    if (gameId && gameState === "playing") await tauriGameCommands.takeBack(gameId, null);
  }

  if (editing) {
    return (
      <EditingCard
        boardRef={boardRef}
        setEditingMode={toggleEditingMode}
        selectedPiece={selectedPiece}
        setSelectedPiece={setSelectedPiece}
      />
    );
  }

  return (
    <Stack h="100%" gap="xs">
      <GameNotation
        topBar
        controls={
          <BoardControls
            editingMode={editing}
            toggleEditingMode={toggleEditingMode}
            dirty={false}
            canTakeBack={players.white.type !== players.black.type}
            onTakeBack={takeBack}
            disableVariations
            allowEditing={allowEditing}
          />
        }
      />
      <MoveControls />
    </Stack>
  );
}
