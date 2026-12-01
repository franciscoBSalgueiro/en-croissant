import { useSessionStorage } from "@mantine/hooks";
import { parseUci } from "chessops";
import { parseFen } from "chessops/fen";
import { useAtom } from "jotai";
import { useContext, useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { commands, type PuzzleDatabaseInfo } from "@/bindings";
import {
  currentPuzzleAtom,
  currentPuzzleTimerAtom,
  progressivePuzzlesAtom,
  puzzleRatingRangeAtom,
  puzzleThemeAtom,
  selectedPuzzleDbAtom,
  trackPuzzleTimeAtom,
} from "@/state/atoms";
import { positionFromFen } from "@/utils/chessops";
import { getPuzzleDatabases, type Completion, type Puzzle } from "@/utils/puzzles";
import { unwrap } from "@/utils/unwrap";
import { TreeStateContext } from "../common/TreeStateContext";

const TIMER_TICK_MS = 100;

export function usePuzzleThemes(selectedDb: string | null) {
  const [selectedTheme, setSelectedTheme] = useAtom(puzzleThemeAtom);
  const [availableThemes, setAvailableThemes] = useState<string[]>([]);
  const [themesTableMissing, setThemesTableMissing] = useState(false);
  const effectiveSelectedTheme =
    selectedTheme && availableThemes.includes(selectedTheme) ? selectedTheme : null;

  useEffect(() => {
    setThemesTableMissing(false);

    if (!selectedDb) {
      setAvailableThemes([]);
      return;
    }

    commands.getPuzzleThemes(selectedDb).then((res) => {
      if (res.status === "ok") {
        setAvailableThemes(res.data);
        return;
      }

      setAvailableThemes([]);

      if (typeof res.error === "string" && res.error.includes("no such table")) {
        setThemesTableMissing(true);
      }
    });
  }, [selectedDb]);

  return { availableThemes, effectiveSelectedTheme, setSelectedTheme, themesTableMissing };
}

export function usePuzzlesSession(id: string) {
  const store = useContext(TreeStateContext)!;
  const setFen = useStore(store, (s) => s.setFen);
  const reset = useStore(store, (s) => s.reset);
  const makeMove = useStore(store, (s) => s.makeMove);

  const [puzzles, setPuzzles] = useSessionStorage<Puzzle[]>({
    key: `${id}-puzzles`,
    defaultValue: [],
  });
  const [currentPuzzle, setCurrentPuzzle] = useAtom(currentPuzzleAtom);

  const [puzzleDbs, setPuzzleDbs] = useState<PuzzleDatabaseInfo[]>([]);
  const [selectedDb, setSelectedDb] = useAtom(selectedPuzzleDbAtom);

  const [settingsOpened, setSettingsOpened] = useState(false);
  const [addOpened, setAddOpened] = useState(false);
  const [deleteModalOpened, setDeleteModalOpened] = useState(false);
  const [isPlayingSolution, setIsPlayingSolution] = useState(false);

  const [ratingRange, setRatingRange] = useAtom(puzzleRatingRangeAtom);
  const [progressive] = useAtom(progressivePuzzlesAtom);
  const [trackTime, setTrackTime] = useAtom(trackPuzzleTimeAtom);
  const [timerStart, setTimerStart] = useAtom(currentPuzzleTimerAtom);

  const [tick, setTick] = useState(0);
  const solutionAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    getPuzzleDatabases().then((databases) => {
      setPuzzleDbs(databases);
      setSelectedDb((current) => (databases.some((db) => db.path === current) ? current : null));
    });
  }, [setSelectedDb]);

  const themes = usePuzzleThemes(selectedDb);

  const isPuzzleIncomplete = puzzles[currentPuzzle]?.completion === "incomplete";
  const elapsedTime =
    timerStart && isPuzzleIncomplete && trackTime
      ? Date.now() - timerStart
      : puzzles[currentPuzzle]?.timeSpent || 0;

  useEffect(() => {
    if (trackTime && isPuzzleIncomplete && timerStart === null) {
      setTimerStart(Date.now());
    }
  }, [trackTime, isPuzzleIncomplete, timerStart, setTimerStart]);

  useEffect(() => {
    if (!trackTime || !isPuzzleIncomplete || timerStart === null) return;

    const displayInterval = setInterval(() => {
      setTick((t) => t + 1);
    }, TIMER_TICK_MS);

    return () => clearInterval(displayInterval);
  }, [trackTime, isPuzzleIncomplete, timerStart]);

  // Persist the elapsed time when the puzzle changes or the panel unmounts
  useEffect(() => {
    return () => {
      if (trackTime && timerStart !== null && isPuzzleIncomplete) {
        const finalElapsed = Date.now() - timerStart;
        setPuzzles((prev) => {
          const newPuzzles = [...prev];
          if (newPuzzles[currentPuzzle]) {
            newPuzzles[currentPuzzle].timeSpent = finalElapsed;
          }
          return newPuzzles;
        });
      }
    };
  }, [trackTime, timerStart, currentPuzzle, isPuzzleIncomplete, setPuzzles]);

  const turnToMove =
    puzzles[currentPuzzle] !== undefined
      ? (positionFromFen(puzzles[currentPuzzle]?.fen)[0]?.turn ?? null)
      : null;

  function setPuzzle(puzzle: { fen: string; moves: string[] }) {
    setFen(puzzle.fen);
    makeMove({ payload: parseUci(puzzle.moves[0])! });
  }

  function loadPuzzleAt(index: number) {
    solutionAbortRef.current?.abort();
    setIsPlayingSolution(false);
    setCurrentPuzzle(index);
    setPuzzle(puzzles[index]);
    if (trackTime) {
      setTimerStart(Date.now() - (puzzles[index].timeSpent || 0));
    }
  }

  function findNextIncomplete(force: boolean) {
    let nextIndex = puzzles.findIndex((p, i) => i > currentPuzzle && p.completion === "incomplete");
    if (nextIndex === -1) {
      nextIndex = puzzles.findIndex((p, i) => i < currentPuzzle && p.completion === "incomplete");
    }
    return force ? -1 : nextIndex;
  }

  async function generatePuzzle(db: string, force: boolean = false) {
    const nextIndex = findNextIncomplete(force);
    if (nextIndex !== -1) {
      loadPuzzleAt(nextIndex);
      return;
    }

    solutionAbortRef.current?.abort();
    setIsPlayingSolution(false);

    let range = ratingRange;
    if (progressive) {
      const rating = puzzles[currentPuzzle]?.rating;
      if (rating) {
        range = [rating + 50, rating + 100];
        setRatingRange([rating + 50, rating + 100]);
      }
    }
    const res = await commands.getPuzzle(db, range[0], range[1], themes.effectiveSelectedTheme);
    const puzzle = unwrap(res);
    const newPuzzle: Puzzle = {
      ...puzzle,
      moves: puzzle.moves.split(" "),
      completion: "incomplete",
    };
    setPuzzles((prev) => [...prev, newPuzzle]);
    setCurrentPuzzle(puzzles.length);
    setPuzzle(newPuzzle);
    if (trackTime) {
      setTimerStart(Date.now());
    }
  }

  async function changeCompletion(completion: Completion) {
    const timeSpent = timerStart !== null ? Date.now() - timerStart : 0;
    const puzzle = puzzles[currentPuzzle];
    setPuzzles((prev) => {
      prev[currentPuzzle].completion = completion;
      prev[currentPuzzle].timeSpent = timeSpent;
      return [...prev];
    });
    setTimerStart(null);

    if (selectedDb && puzzle?.id) {
      const res = await commands.getThemesForPuzzle(selectedDb, puzzle.id);
      if (res.status === "ok") {
        setPuzzles((prev) => {
          prev[currentPuzzle].themes = res.data;
          return [...prev];
        });
      }
    }
  }

  function selectPuzzle(i: number) {
    if (i === currentPuzzle) return;
    solutionAbortRef.current?.abort();
    setIsPlayingSolution(false);
    setCurrentPuzzle(i);
    setPuzzle(puzzles[i]);
    if (puzzles[i].completion === "incomplete") {
      setTimerStart(Date.now() - (puzzles[i].timeSpent || 0));
    } else {
      setTimerStart(null);
    }
  }

  function clearSession() {
    setPuzzles([]);
    reset();
    setTimerStart(null);
    setIsPlayingSolution(false);
  }

  async function deleteSelectedDatabase() {
    if (!selectedDb) return;
    await commands.deletePuzzleDatabase(selectedDb);
    setPuzzleDbs((dbs) => dbs.filter((db) => db.path !== selectedDb));
    setSelectedDb(null);
    setPuzzles([]);
    reset();
    setTimerStart(null);
    setIsPlayingSolution(false);
  }

  async function confirmDelete() {
    try {
      await deleteSelectedDatabase();
    } finally {
      setDeleteModalOpened(false);
    }
  }

  function analyzePuzzle() {
    const puzzle = puzzles[currentPuzzle];
    return puzzle
      ? {
          pgn: puzzle.moves.join(" "),
          fen: puzzle.fen,
          orientation:
            parseFen(puzzle.fen).unwrap().turn === "white" ? ("black" as const) : ("white" as const),
        }
      : null;
  }

  return {
    puzzles,
    setPuzzles,
    currentPuzzle,
    setCurrentPuzzle,
    puzzleDbs,
    setPuzzleDbs,
    selectedDb,
    setSelectedDb,
    settingsOpened,
    setSettingsOpened,
    addOpened,
    setAddOpened,
    deleteModalOpened,
    setDeleteModalOpened,
    isPlayingSolution,
    setIsPlayingSolution,
    trackTime,
    setTrackTime,
    timerStart,
    setTimerStart,
    themes,
    isPuzzleIncomplete,
    elapsedTime,
    turnToMove,
    solutionAbortRef,
    generatePuzzle,
    changeCompletion,
    selectPuzzle,
    clearSession,
    confirmDelete,
    analyzePuzzle,
    tick,
  };
}
