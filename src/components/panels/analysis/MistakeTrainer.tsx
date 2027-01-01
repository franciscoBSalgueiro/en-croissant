import { Badge, Box, Button, Group, Stack, Text, TextInput } from "@mantine/core";
import { useAtom } from "jotai";
import { useContext, useEffect, useMemo, useState } from "react";
import { useStore } from "zustand";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { mistakeTrainingPhaseAtom } from "@/state/atoms";
import {
  collectMistakeExercises,
  isCorrectTrainingAnswer,
  MISTAKE_TRAINING_MOVE_EVENT,
  type MistakeExercise,
  type MistakeTrainingMoveDetail,
} from "@/utils/training";

type Result = "correct" | "incorrect" | "revealed";

export default function MistakeTrainer() {
  const store = useContext(TreeStateContext)!;
  const root = useStore(store, (s) => s.root);
  const goToMove = useStore(store, (s) => s.goToMove);
  const [phase, setPhase] = useAtom(mistakeTrainingPhaseAtom);
  const [exercises, setExercises] = useState<MistakeExercise[]>([]);
  const [index, setIndex] = useState(0);
  const [guess, setGuess] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [score, setScore] = useState({ correct: 0, answered: 0 });

  const available = useMemo(() => collectMistakeExercises(root), [root]);
  const whiteCount = available.filter((item) => item.side === "white").length;
  const blackCount = available.filter((item) => item.side === "black").length;
  const exercise = phase === "idle" ? undefined : exercises[index];

  useEffect(() => () => setPhase("idle"), [setPhase]);

  useEffect(() => {
    if (phase !== "guess" || !exercise?.bestUci) return;
    const handleBoardMove = (event: Event) => {
      const detail = (event as CustomEvent<MistakeTrainingMoveDetail>).detail;
      if (!detail?.uci || !exercise.bestUci) return;
      const correct = isCorrectTrainingAnswer(exercise.parent.fen, detail.uci, exercise.bestUci);
      setScore((previous) => ({
        correct: previous.correct + (correct ? 1 : 0),
        answered: previous.answered + 1,
      }));
      setGuess(detail.san || detail.uci);
      setResult(correct ? "correct" : "incorrect");
      setPhase("revealed");
      goToMove(exercise.position);
    };
    window.addEventListener(MISTAKE_TRAINING_MOVE_EVENT, handleBoardMove);
    return () => window.removeEventListener(MISTAKE_TRAINING_MOVE_EVENT, handleBoardMove);
  }, [phase, exercise, goToMove, setPhase]);

  const start = (side: "white" | "black") => {
    const list = available.filter((item) => item.side === side);
    setExercises(list);
    setIndex(0);
    setScore({ correct: 0, answered: 0 });
    setGuess("");
    setResult(null);
    if (!list.length) {
      setPhase("idle");
      return;
    }
    setPhase("guess");
    goToMove(list[0].parentPosition);
  };

  const finish = () => {
    setPhase("idle");
    setResult(null);
    setGuess("");
    setIndex(0);
  };

  const submit = () => {
    if (!exercise?.bestUci || phase !== "guess" || !guess.trim()) return;
    const correct = isCorrectTrainingAnswer(exercise.parent.fen, guess, exercise.bestUci);
    setScore((previous) => ({
      correct: previous.correct + (correct ? 1 : 0),
      answered: previous.answered + 1,
    }));
    setResult(correct ? "correct" : "incorrect");
    setPhase("revealed");
    goToMove(exercise.position);
  };

  const reveal = () => {
    if (phase !== "guess") return;
    setScore((previous) => ({ ...previous, answered: previous.answered + 1 }));
    setResult("revealed");
    setPhase("revealed");
    goToMove(exercise!.position);
  };

  const next = () => {
    if (index + 1 >= exercises.length) {
      finish();
      return;
    }
    const nextIndex = index + 1;
    setIndex(nextIndex);
    setGuess("");
    setResult(null);
    setPhase("guess");
    goToMove(exercises[nextIndex].parentPosition);
  };

  if (phase === "idle") {
    return (
      <Stack gap={4}>
        <Group gap="xs">
          <Button size="xs" variant="light" disabled={!whiteCount} onClick={() => start("white")}>
            Train White mistakes ({whiteCount})
          </Button>
          <Button
            size="xs"
            variant="light"
            color="grape"
            disabled={!blackCount}
            onClick={() => start("black")}
          >
            Train Black mistakes ({blackCount})
          </Button>
        </Group>
        <Text size="xs" c="dimmed">
          {whiteCount + blackCount
            ? "Practice finding the better move in each side's inaccuracies, mistakes, and blunders."
            : "Generate a report to collect positions for mistake training."}
        </Text>
      </Stack>
    );
  }

  if (!exercise) return null;

  return (
    <Box>
      <Stack gap="xs">
        <Group gap="xs" justify="space-between">
          <Group gap="xs">
            <Badge size="sm" variant="light">
              Mistake training · {exercise.side === "white" ? "White" : "Black"}
            </Badge>
            <Text size="sm" fw={600}>
              {index + 1} of {exercises.length}
            </Text>
          </Group>
          <Text size="xs" c="dimmed">
            Correct: {score.correct} / {score.answered}
          </Text>
        </Group>
        <Text size="sm">{exercise.prompt}. Find the better move.</Text>
        {phase === "guess" ? (
          <Group gap="xs" align="flex-end">
            <TextInput
              size="xs"
              flex={1}
              placeholder="Enter SAN or UCI, e.g. Nf3 or g1f3"
              value={guess}
              onChange={(event) => setGuess(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") submit();
              }}
            />
            <Button size="xs" onClick={submit} disabled={!guess.trim()}>
              Check answer
            </Button>
            <Button size="xs" variant="default" onClick={reveal}>
              Show answer
            </Button>
          </Group>
        ) : (
          <Stack gap={4}>
            <Text size="sm" fw={700} c={result === "correct" ? "green" : "orange"}>
              {result === "correct"
                ? "Correct!"
                : result === "incorrect"
                  ? `Not quite. You tried ${guess.trim()}.`
                  : "Answer revealed."}
            </Text>
            <Text size="sm">
              Best move: <strong>{exercise.best}</strong>. Played: {exercise.played}.
            </Text>
            <Text size="sm" lh={1.45}>
              {exercise.explanation}
            </Text>
            <Group gap="xs">
              <Button size="xs" onClick={next}>
                {index + 1 >= exercises.length ? "Finish" : "Next mistake"}
              </Button>
              <Button size="xs" variant="subtle" onClick={finish}>
                Exit training
              </Button>
            </Group>
          </Stack>
        )}
      </Stack>
    </Box>
  );
}
