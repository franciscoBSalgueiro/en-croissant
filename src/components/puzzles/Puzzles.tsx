import {
  Accordion,
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Divider,
  Group,
  Paper,
  Portal,
  RangeSlider,
  ScrollArea,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  Tooltip,
} from "@mantine/core";
import {
  IconAlertTriangle,
  IconFlame,
  IconPlus,
  IconSettings,
  IconTrash,
  IconX,
  IconZoomCheck,
} from "@tabler/icons-react";
import { isNormal, makeSquare, makeUci, parseUci } from "chessops";
import { useAtom, useSetAtom } from "jotai";
import { useContext, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";
import type { PuzzleDatabaseInfo } from "@/bindings";
import {
  activeTabAtom,
  hidePuzzleRatingAtom,
  jumpToNextPuzzleAtom,
  progressivePuzzlesAtom,
  puzzleRatingRangeAtom,
  tabsAtom,
  trackPuzzleTimeAtom,
} from "@/state/atoms";
import { formatThemeLabel, formatTime } from "@/utils/format";
import type { Completion, Puzzle } from "@/utils/puzzles";
import { createTab } from "@/utils/tabs";
import { defaultTree } from "@/utils/treeReducer";
import ChallengeHistory from "../common/ChallengeHistory";
import ConfirmModal from "../common/ConfirmModal";
import GameNotation from "../common/GameNotation";
import MoveControls from "../common/MoveControls";
import { TreeStateContext } from "../common/TreeStateContext";
import AddPuzzle from "./AddPuzzle";
import PuzzleBoard from "./PuzzleBoard";
import { usePuzzlesSession, usePuzzleThemes } from "./usePuzzlesSession";

const ADD_NEW_OPTION = "add";

function Puzzles({ id }: { id: string }) {
  const [, setTabs] = useAtom(tabsAtom);
  const setActiveTab = useSetAtom(activeTabAtom);
  const session = usePuzzlesSession(id);
  const { puzzles, currentPuzzle, selectedDb, themes } = session;

  return (
    <>
      <Portal target="#left" style={{ height: "100%" }}>
        <PuzzleBoard
          key={currentPuzzle}
          puzzles={puzzles}
          currentPuzzle={currentPuzzle}
          changeCompletion={session.changeCompletion}
          generatePuzzle={session.generatePuzzle}
          db={selectedDb}
        />
      </Portal>
      <Portal target="#topRight" style={{ height: "100%" }}>
        <Paper h="100%" withBorder p="md" style={{ overflow: "hidden" }}>
          <AddPuzzle
            puzzleDbs={session.puzzleDbs}
            opened={session.addOpened}
            setOpened={session.setAddOpened}
            setPuzzleDbs={session.setPuzzleDbs}
          />
          <ConfirmModal
            title="Delete Puzzle Database"
            description="Are you sure you want to delete this puzzle database?"
            opened={session.deleteModalOpened}
            onClose={() => session.setDeleteModalOpened(false)}
            onConfirm={session.confirmDelete}
          />
          <PuzzleToolbar
            puzzleDbs={session.puzzleDbs}
            selectedDb={selectedDb}
            onSelectDb={(value) => {
              if (value === ADD_NEW_OPTION) {
                session.setAddOpened(true);
              } else {
                session.setSelectedDb(value);
              }
            }}
            onDelete={() => session.setDeleteModalOpened(true)}
            onToggleSettings={() => session.setSettingsOpened((open) => !open)}
          />
          <PuzzleSettings
            themes={themes}
            settingsOpened={session.settingsOpened}
            setSettingsOpened={session.setSettingsOpened}
            onTrackTimeChange={(enabled) => {
              if (!enabled) session.setTimerStart(null);
              session.setTrackTime(enabled);
            }}
          />
          <PuzzleStats
            puzzle={puzzles[currentPuzzle]}
            puzzles={puzzles}
            elapsedTime={session.elapsedTime}
          />
          <PuzzleActions
            turnToMove={session.turnToMove}
            disabled={!selectedDb}
            onNewPuzzle={() => session.generatePuzzle(selectedDb!, true)}
            onAnalyze={() => {
              const analysis = session.analyzePuzzle();
              if (!analysis) return;
              createTab({
                tab: { name: "Puzzle Analysis", type: "analysis" },
                setTabs,
                setActiveTab,
                pgn: analysis.pgn,
                headers: {
                  ...defaultTree().headers,
                  fen: analysis.fen,
                  orientation: analysis.orientation,
                },
              });
            }}
            onClear={session.clearSession}
          />
          <PuzzleSolutionControls
            puzzle={puzzles[currentPuzzle]}
            solutionAbortRef={session.solutionAbortRef}
            isPlayingSolution={session.isPlayingSolution}
            setIsPlayingSolution={session.setIsPlayingSolution}
            changeCompletion={session.changeCompletion}
          />
        </Paper>
      </Portal>
      <PuzzleHistory puzzles={puzzles} currentPuzzle={currentPuzzle} select={session.selectPuzzle} />
    </>
  );
}

function PuzzleToolbar({
  puzzleDbs,
  selectedDb,
  onSelectDb,
  onDelete,
  onToggleSettings,
}: {
  puzzleDbs: PuzzleDatabaseInfo[];
  selectedDb: string | null;
  onSelectDb: (value: string) => void;
  onDelete: () => void;
  onToggleSettings: () => void;
}) {
  const { t } = useTranslation();
  const options = puzzleDbs
    .map((p) => ({ label: p.title.replace(/\.(duckdb|db3)$/i, ""), value: p.path }))
    .concat({ label: `+ ${t("Common.AddNew")}`, value: ADD_NEW_OPTION });

  return (
    <Group justify="space-between" pb="sm">
      <Select
        style={{ flex: 1 }}
        data={options}
        value={selectedDb}
        clearable={false}
        placeholder={t("Puzzle.SelectDatabase")}
        onChange={(v) => v && onSelectDb(v)}
      />
      <Group gap="xs">
        <Tooltip label="Delete database">
          <ActionIcon color="red" disabled={!selectedDb} onClick={onDelete}>
            <IconTrash size={20} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label={t("SideBar.Settings")}>
          <ActionIcon onClick={onToggleSettings}>
            <IconSettings size={20} />
          </ActionIcon>
        </Tooltip>
      </Group>
    </Group>
  );
}

function PuzzleActions({
  turnToMove,
  disabled,
  onNewPuzzle,
  onAnalyze,
  onClear,
}: {
  turnToMove: "white" | "black" | null;
  disabled: boolean;
  onNewPuzzle: () => void;
  onAnalyze: () => void;
  onClear: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Group justify="space-between">
      <Group gap="xs" wrap="nowrap">
        {turnToMove && (
          <Box
            aria-hidden="true"
            w="1.25rem"
            h="1.25rem"
            style={{
              flexShrink: 0,
              backgroundColor: turnToMove === "white" ? "#000" : "#fff",
              border: "1px solid var(--mantine-color-gray-6)",
              borderRadius: "2px",
            }}
          />
        )}
        <Text fz="1.75rem" fw={500}>
          {!turnToMove ? "" : turnToMove === "white" ? t("Fen.BlackToMove") : t("Fen.WhiteToMove")}
        </Text>
      </Group>
      <Group gap="xs">
        <Tooltip label={t("Puzzle.NewPuzzle")}>
          <ActionIcon disabled={disabled} onClick={onNewPuzzle}>
            <IconPlus />
          </ActionIcon>
        </Tooltip>
        <Tooltip label={t("Puzzle.AnalyzePosition")}>
          <ActionIcon disabled={disabled} onClick={onAnalyze}>
            <IconZoomCheck />
          </ActionIcon>
        </Tooltip>
        <Tooltip label={t("Puzzle.ClearSession")}>
          <ActionIcon onClick={onClear}>
            <IconX />
          </ActionIcon>
        </Tooltip>
      </Group>
    </Group>
  );
}


function PuzzleSolutionControls({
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
  const makeMove = useStore(store, (s) => s.makeMove);
  const goToStart = useStore(store, (s) => s.goToStart);
  const setShapes = useStore(store, (s) => s.setShapes);
  const currentMove = useStore(store, (s) => s.currentNode().move);
  const currentlyOnLastMoveOrNoLastMove = (): boolean => {
    if (!currentMove) return true;

    const moves = puzzle?.moves;
    if (!moves) return true;

    const lastMoveIndex = moves.indexOf(makeUci(currentMove));
    return lastMoveIndex + 1 === moves.length;
  };

  const nextMoveUci = () => {
    if (!puzzle || !currentMove) return;

    const indexOfNextMoveToPlay = puzzle.moves.indexOf(makeUci(currentMove)) + 1;
    const nextMoveUci = puzzle.moves[indexOfNextMoveToPlay];
    if (!nextMoveUci) return;

    const nextMove = parseUci(nextMoveUci);
    if (!nextMove || !isNormal(nextMove)) return;

    return nextMove;
  };

  return (
    <Group grow>
      <Button
        mt="sm"
        variant="light"
        fullWidth
        onClick={async () => {
          solutionAbortRef.current?.abort();
          setIsPlayingSolution(false);
          const abortController = new AbortController();
          solutionAbortRef.current = abortController;
          if (!puzzle) return;

          if (puzzle.completion === "incomplete") {
            changeCompletion("incorrect");
          }

          if (currentlyOnLastMoveOrNoLastMove()) return;

          const nextMove = nextMoveUci();
          if (!nextMove) return;

          const from = makeSquare(nextMove.from);
          const to = makeSquare(nextMove.to);
          const currentShapes = store.getState().currentNode().shapes;

          // Progressive hints: circle > arrow > clear
          const hasCircle = currentShapes.some((s) => s.orig === from && !s.dest);
          const hasArrow = currentShapes.some((s) => s.orig === from && s.dest === to);

          if (hasArrow) {
            // Third click: Remove all hint shapes for this move
            setShapes(
              currentShapes.filter((s) => !(s.orig === from && (!s.dest || s.dest === to))),
            );
          } else if (hasCircle) {
            // Second click: Replace circle with arrow
            setShapes([
              ...currentShapes.filter((s) => !(s.orig === from && !s.dest)),
              { orig: from, dest: to, brush: "green" },
            ]);
          } else {
            // First click: Add circle
            setShapes([...currentShapes, { orig: from, dest: undefined, brush: "green" }]);
          }
        }}
        disabled={!puzzle || currentlyOnLastMoveOrNoLastMove() || isPlayingSolution}
      >
        {t("Puzzle.GetAHint")}
      </Button>
      <Button
        mt="sm"
        variant="light"
        fullWidth
        onClick={async () => {
          solutionAbortRef.current?.abort();
          const abortController = new AbortController();
          solutionAbortRef.current = abortController;

          if (!puzzle) return;
          if (puzzle.completion === "incomplete") {
            changeCompletion("incorrect");
          }
          setIsPlayingSolution(true);
          goToStart();
          for (let i = 0; i < puzzle.moves.length; i++) {
            if (abortController.signal.aborted) break;
            makeMove({
              payload: parseUci(puzzle.moves[i])!,
              mainline: true,
            });
            await new Promise((r) => setTimeout(r, 500));
          }
          setIsPlayingSolution(false);
        }}
        disabled={!puzzle}
      >
        {t("Puzzle.ViewSolution")}
      </Button>
    </Group>
  );
}

function PuzzleSettings({
  themes,
  settingsOpened,
  setSettingsOpened,
  onTrackTimeChange,
}: {
  themes: ReturnType<typeof usePuzzleThemes>;
  settingsOpened: boolean;
  setSettingsOpened: (opened: boolean) => void;
  onTrackTimeChange: (enabled: boolean) => void;
}) {
  const { t } = useTranslation();
  const [ratingRange, setRatingRange] = useAtom(puzzleRatingRangeAtom);
  const [progressive, setProgressive] = useAtom(progressivePuzzlesAtom);
  const [hideRating, setHideRating] = useAtom(hidePuzzleRatingAtom);
  const [trackTime] = useAtom(trackPuzzleTimeAtom);
  const { availableThemes, effectiveSelectedTheme, setSelectedTheme, themesTableMissing } = themes;
  const [jumpToNextPuzzleImmediately, setJumpToNextPuzzleImmediately] =
    useAtom(jumpToNextPuzzleAtom);

  return (
    <Accordion
      value={settingsOpened ? "settings" : null}
      onChange={(v) => setSettingsOpened(v === "settings")}
      mb="sm"
    >
      <Accordion.Item value="settings">
        <Accordion.Panel>
          <Stack gap="md">
            {themesTableMissing && (
              <Alert icon={<IconAlertTriangle />} title="Puzzle database outdated" color="yellow">
                This database does not support themes. Update to the latest puzzle DB.
              </Alert>
            )}
            <div>
              <Text size="sm" fw={500} mb={4}>
                {t("Puzzle.RatingRange")}
              </Text>
              <RangeSlider
                min={600}
                my="md"
                max={2800}
                value={ratingRange}
                onChange={setRatingRange}
                disabled={progressive}
                marks={[
                  { value: 600, label: "600" },
                  { value: 1700, label: "1700" },
                  { value: 2800, label: "2800" },
                ]}
              />
            </div>
            <Select
              label="Theme"
              placeholder="All themes"
              data={availableThemes.map((theme) => ({
                label: formatThemeLabel(theme),
                value: theme,
              }))}
              value={effectiveSelectedTheme}
              onChange={setSelectedTheme}
              clearable
              searchable
            />
            <SimpleGrid cols={2} spacing="sm">
              <Switch
                label={t("Puzzle.Progressive")}
                description={t("Puzzle.Progressive.Desc")}
                checked={progressive}
                onChange={(event) => setProgressive(event.currentTarget.checked)}
              />
              <Switch
                label={t("Puzzle.HideRating")}
                description={t("Puzzle.HideRating.Desc")}
                checked={hideRating}
                onChange={(event) => setHideRating(event.currentTarget.checked)}
              />
              <Switch
                label={t("Puzzle.JumpToNextPuzzleImmediately")}
                description={t("Puzzle.JumpToNextPuzzleImmediately.Desc")}
                checked={jumpToNextPuzzleImmediately}
                onChange={(event) => setJumpToNextPuzzleImmediately(event.currentTarget.checked)}
              />
              <Switch
                label={t("Puzzle.TrackPuzzleTime")}
                description={t("Puzzle.TrackPuzzleTime.Desc")}
                checked={trackTime}
                onChange={(event) => {
                  onTrackTimeChange(event.currentTarget.checked);
                }}
              />
            </SimpleGrid>
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>
    </Accordion>
  );
}

function PuzzleStats({
  puzzle,
  puzzles,
  elapsedTime,
}: {
  puzzle: Puzzle | undefined;
  puzzles: Puzzle[];
  elapsedTime: number;
}) {
  const { t } = useTranslation();
  const [hideRating] = useAtom(hidePuzzleRatingAtom);
  const [trackTime] = useAtom(trackPuzzleTimeAtom);
  const isPuzzleIncomplete = puzzle?.completion === "incomplete";
  const wonPuzzles = puzzles.filter((p) => p.completion === "correct");
  const lostPuzzles = puzzles.filter((p) => p.completion === "incorrect");

  const totalCompleted = wonPuzzles.length + lostPuzzles.length;
  const accuracy =
    totalCompleted > 0 ? Math.round((wonPuzzles.length / totalCompleted) * 100) : null;

  let currentStreak = 0;
  for (let i = puzzles.length - 1; i >= 0; i--) {
    if (puzzles[i].completion === "correct") currentStreak++;
    else if (puzzles[i].completion === "incorrect") break;
  }

  const avgTimeSeconds =
    wonPuzzles.length > 0
      ? wonPuzzles.reduce((acc, p) => acc + (p.timeSpent || 0), 0) / wonPuzzles.length / 1000
      : 0;

  return (
    <>
      <Group grow>
        <Paper withBorder p="xs">
          <Text size="xs" c="dimmed">
            {t("Puzzle.Rating")}
          </Text>
          <Text fw={700} size="lg">
            {isPuzzleIncomplete && hideRating && puzzle?.rating ? "?" : puzzle?.rating || "-"}
          </Text>
        </Paper>

        {trackTime && (
          <Paper withBorder p="xs">
            <Text size="xs" c="dimmed">
              {t("Puzzle.Time")}
            </Text>
            <Text fw={700} size="lg" ff="monospace">
              {formatTime(elapsedTime)}
            </Text>
          </Paper>
        )}

        <Paper withBorder p="xs">
          <Text size="xs" c="dimmed">
            {t("Puzzle.Accuracy")}
          </Text>
          <Text
            fw={700}
            size="lg"
            c={accuracy === null ? "dimmed" : accuracy >= 50 ? "teal" : "orange"}
          >
            {accuracy !== null ? `${accuracy}%` : "-"}
          </Text>
        </Paper>

        <Paper withBorder p="xs">
          <Text size="xs" c="dimmed">
            {t("Puzzle.Streak")}
          </Text>
          <Group gap={2}>
            <Text fw={700} size="lg">
              {currentStreak}
            </Text>
            <IconFlame size={20} color="orange" />
          </Group>
        </Paper>

        {trackTime && avgTimeSeconds > 0 && (
          <Paper withBorder p="xs">
            <Text size="xs" c="dimmed">
              {t("Puzzle.AvgTime")}
            </Text>
            <Text fw={700} size="lg">
              {avgTimeSeconds.toFixed(1)}s
            </Text>
          </Paper>
        )}
      </Group>
      <Divider my="sm" />
      {!isPuzzleIncomplete && (puzzle?.themes?.length ?? 0) > 0 && (
        <Group gap="xs" mb="sm">
          {puzzle?.themes?.map((theme) => (
            <Badge key={theme} variant="light" size="sm">
              {formatThemeLabel(theme)}
            </Badge>
          ))}
        </Group>
      )}
    </>
  );
}

function PuzzleHistory({
  puzzles,
  currentPuzzle,
  select,
}: {
  puzzles: Puzzle[];
  currentPuzzle: number;
  select: (index: number) => void;
}) {
  return (
    <Portal target="#bottomRight" style={{ height: "100%" }}>
      <Stack h="100%" gap="xs">
        <Paper withBorder p="md" mih="5rem">
          <ScrollArea h="100%" offsetScrollbars>
            <ChallengeHistory
              challenges={puzzles.map((p) => ({
                ...p,
                label: p.rating?.toString() ?? "-",
              }))}
              current={currentPuzzle}
              select={select}
            />
          </ScrollArea>
        </Paper>
        <Stack flex={1} gap="xs">
          <GameNotation />
          <MoveControls readOnly />
        </Stack>
      </Stack>
    </Portal>
  );
}

export default Puzzles;
