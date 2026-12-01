import { Button, Group } from "@mantine/core";
import { parseUci } from "chessops";
import { useContext, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";
import type { Completion, Puzzle } from "@/utils/puzzles";
import { TreeStateContext } from "../common/TreeStateContext";
import {
  hintSquaresFor,
  isOnLastMove,
  nextHintShapes,
  SOLUTION_STEP_DELAY_MS,
} from "./puzzleSolution";

function useSolutionRunner(
  puzzle: Puzzle | undefined,
  solutionAbortRef: RefObject<AbortController | null>,
  setIsPlayingSolution: (playing: boolean) => void,
  changeCompletion: (completion: Completion) => Promise<void>,
) {
  const store = useContext(TreeStateContext)!;
  const makeMove = useStore(store, (s) => s.makeMove);
  const goToStart = useStore(store, (s) => s.goToStart);
  const setShapes = useStore(store, (s) => s.setShapes);

  function showHint() {
    solutionAbortRef.current?.abort();
    setIsPlayingSolution(false);
    solutionAbortRef.current = new AbortController();
    if (!puzzle) return;

    if (puzzle.completion === "incomplete") {
      void changeCompletion("incorrect");
    }

    const squares = hintSquaresFor(puzzle, store.getState().currentNode().move);
    if (!squares) return;

    setShapes(nextHintShapes(store.getState().currentNode().shapes, squares.from, squares.to));
  }

  async function playSolution() {
    solutionAbortRef.current?.abort();
    const abortController = new AbortController();
    solutionAbortRef.current = abortController;

    if (!puzzle) return;
    if (puzzle.completion === "incomplete") {
      void changeCompletion("incorrect");
    }
    setIsPlayingSolution(true);
    goToStart();
    for (const move of puzzle.moves) {
      if (abortController.signal.aborted) break;
      makeMove({ payload: parseUci(move)!, mainline: true });
      await new Promise((resolve) => setTimeout(resolve, SOLUTION_STEP_DELAY_MS));
    }
    setIsPlayingSolution(false);
  }

  return { showHint, playSolution };
}

export default function PuzzleSolutionControls({
  puzzle,
  solutionAbortRef,
  isPlayingSolution,
  setIsPlayingSolution,
  changeCompletion,
}: {
  puzzle: Puzzle | undefined;
  solutionAbortRef: RefObject<AbortController | null>;
  isPlayingSolution: boolean;
  setIsPlayingSolution: (playing: boolean) => void;
  changeCompletion: (completion: Completion) => Promise<void>;
}) {
  const { t } = useTranslation();
  const store = useContext(TreeStateContext)!;
  const currentMove = useStore(store, (s) => s.currentNode().move);
  const { showHint, playSolution } = useSolutionRunner(
    puzzle,
    solutionAbortRef,
    setIsPlayingSolution,
    changeCompletion,
  );

  return (
    <Group grow>
      <Button
        mt="sm"
        variant="light"
        fullWidth
        onClick={showHint}
        disabled={!puzzle || isOnLastMove(puzzle, currentMove) || isPlayingSolution}
      >
        {t("Puzzle.GetAHint")}
      </Button>
      <Button mt="sm" variant="light" fullWidth onClick={playSolution} disabled={!puzzle}>
        {t("Puzzle.ViewSolution")}
      </Button>
    </Group>
  );
}
