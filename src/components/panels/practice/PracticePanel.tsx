import { Button, Group, Stack, Tabs, Divider } from "@mantine/core";
import { useToggle } from "@mantine/hooks";
import { IconBook, IconTarget } from "@tabler/icons-react";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { useHotkeys } from "react-hotkeys-hook";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";
import ConfirmModal from "@/components/common/ConfirmModal";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import {
  buildFromTree,
  getCardForReview,
  getStats,
  syncDeck,
  updateCardPerformance,
} from "@/components/files/opening";
import {
  currentEvalOpenAtom,
  currentInvisibleAtom,
  currentPracticeTabAtom,
  currentShowCommentsAtom,
  currentTabAtom,
  deckAtomFamily,
  type PracticeSessionStats,
  practiceAutoDifficultyAtom,
  practiceCardStartTimeAtom,
  practiceSessionStatsAtom,
  practiceStateAtom,
} from "@/state/atoms";
import { getTabFile, getTabGameNumber } from "@/utils/tabs";
import { findFen } from "@/utils/treeReducer";
import { LogsModal, PositionsModal } from "./PracticeModals";
import RepertoireInfo from "./RepertoireInfo";
import { DeckStats, PracticeProgress, SessionStats } from "./PracticeStats";
import {
  AllPracticedPanel,
  DeckSyncAlert,
  IncorrectPanel,
  NoPositionsAlert,
  QualityRatingPanel,
  StartPracticeButton,
  WaitingPanel,
} from "./PracticeSessionPanels";

const AUTO_ADVANCE_DELAY_MS = 300;
const SYNC_MESSAGE_TIMEOUT_MS = 5000;

function useDeckSync() {
  const store = useContext(TreeStateContext)!;
  const root = useStore(store, (s) => s.root);
  const headers = useStore(store, (s) => s.headers);
  const currentTab = useAtomValue(currentTabAtom);
  const tabFile = getTabFile(currentTab);
  const [deck, setDeck] = useAtom(
    deckAtomFamily({ file: tabFile?.path || "", game: getTabGameNumber(currentTab) }),
  );
  const [syncMessage, setSyncMessage] = useState<{ added: number; removed: number } | null>(null);
  const lastSyncedTreeRef = useRef<string | null>(null);

  useEffect(() => {
    const treeFingerprint = JSON.stringify(root);
    if (lastSyncedTreeRef.current === treeFingerprint) return;

    const orientation = headers.orientation || "white";
    const start = headers.start || [];

    if (deck.positions.length === 0) {
      const built = buildFromTree(root, orientation, start);
      if (built.length > 0) setDeck({ positions: built, logs: [] });
    } else {
      const { positions, added, removed } = syncDeck(deck.positions, root, orientation, start);
      if (added > 0 || removed > 0) {
        setDeck((prev) => ({ ...prev, positions }));
        setSyncMessage({ added, removed });
        setTimeout(() => setSyncMessage(null), SYNC_MESSAGE_TIMEOUT_MS);
      }
    }
    lastSyncedTreeRef.current = treeFingerprint;
  }, [root, headers, setDeck, deck.positions]);

  return { deck, setDeck, tabFile, syncMessage, setSyncMessage };
}

function usePracticeSession(deckPositions: ReturnType<typeof useDeckSync>["deck"]["positions"]) {
  const store = useContext(TreeStateContext)!;
  const root = useStore(store, (s) => s.root);
  const goToMove = useStore(store, (s) => s.goToMove);
  const setPracticePath = useStore(store, (s) => s.setPracticePath);

  const setInvisible = useSetAtom(currentInvisibleAtom);
  const setShowComments = useSetAtom(currentShowCommentsAtom);
  const setEvalOpen = useSetAtom(currentEvalOpenAtom);
  const [practiceState, setPracticeState] = useAtom(practiceStateAtom);
  const [sessionStats, setSessionStats] = useAtom(practiceSessionStatsAtom);
  const setCardStartTime = useSetAtom(practiceCardStartTimeAtom);
  const practiceAutoDifficulty = useAtomValue(practiceAutoDifficultyAtom);

  const resetToIdle = useCallback(() => {
    setPracticeState({ phase: "idle" });
    setPracticePath(null);
    setInvisible(false);
    setShowComments(true);
    setEvalOpen(true);
    setSessionStats({
      mode: "anki",
      remainingPositions: [],
      correct: 0,
      incorrect: 0,
      streak: 0,
      bestStreak: 0,
    });
  }, [
    setPracticeState,
    setPracticePath,
    setInvisible,
    setShowComments,
    setEvalOpen,
    setSessionStats,
  ]);

  const newPractice = useCallback(
    (overrides?: Partial<PracticeSessionStats>) => {
      if (deckPositions.length === 0) return;

      const mode = overrides?.mode ?? sessionStats.mode;
      const remaining = overrides?.remainingPositions ?? sessionStats.remainingPositions;
      const card =
        mode === "full"
          ? remaining.length > 0
            ? deckPositions[remaining[0]]
            : null
          : getCardForReview(deckPositions);

      if (!card) {
        setPracticeState({ phase: "idle" });
        setPracticePath(null);
        setInvisible(false);
        setShowComments(true);
        setEvalOpen(true);
        return;
      }
      const path = findFen(card.fen, root);
      goToMove(path);
      setPracticePath(path);
      setInvisible(true);
      setShowComments(false);
      setEvalOpen(false);
      setCardStartTime(Date.now());
      setPracticeState({ phase: "waiting", currentFen: card.fen });
    },
    [
      deckPositions,
      sessionStats.mode,
      sessionStats.remainingPositions,
      root,
      goToMove,
      setPracticePath,
      setInvisible,
      setShowComments,
      setEvalOpen,
      setCardStartTime,
      setPracticeState,
    ],
  );

  const recordAnswer = useCallback(() => {
    setSessionStats((prev) => ({
      ...prev,
      correct: prev.correct + 1,
      streak: prev.streak + 1,
      bestStreak: Math.max(prev.bestStreak, prev.streak + 1),
    }));
  }, [setSessionStats]);

  return {
    practiceState,
    setPracticeState,
    sessionStats,
    setSessionStats,
    practiceAutoDifficulty,
    newPractice,
    recordAnswer,
    resetToIdle,
  };
}

function PracticePanel() {
  const { t } = useTranslation();
  const store = useContext(TreeStateContext)!;
  const root = useStore(store, (s) => s.root);
  const headers = useStore(store, (s) => s.headers);
  const goToMove = useStore(store, (s) => s.goToMove);
  const setPracticePath = useStore(store, (s) => s.setPracticePath);
  const currentFen = useStore(store, (s) => s.currentNode().fen);

  const { deck, setDeck, tabFile, syncMessage, setSyncMessage } = useDeckSync();
  const {
    practiceState,
    setPracticeState,
    sessionStats,
    setSessionStats,
    practiceAutoDifficulty,
    newPractice,
    recordAnswer,
    resetToIdle,
  } = usePracticeSession(deck.positions);

  const setInvisible = useSetAtom(currentInvisibleAtom);
  const setShowComments = useSetAtom(currentShowCommentsAtom);
  const setEvalOpen = useSetAtom(currentEvalOpenAtom);

  const stats = getStats(deck.positions);
  const [resetModal, toggleResetModal] = useToggle();
  const [positionsOpen, setPositionsOpen] = useToggle();
  const [logsOpen, setLogsOpen] = useToggle();
  const [tab, setTab] = useAtom(currentPracticeTabAtom);

  // Auto-advance after a correct answer
  useEffect(() => {
    if (practiceState.phase !== "correct") return;

    if (sessionStats.mode === "full") {
      const timer = setTimeout(() => {
        const remainingPositions = sessionStats.remainingPositions.slice(1);
        setSessionStats((prev) => ({
          ...prev,
          remainingPositions,
          correct: prev.correct + 1,
          streak: prev.streak + 1,
          bestStreak: Math.max(prev.bestStreak, prev.streak + 1),
        }));
        newPractice({ remainingPositions, mode: "full" });
      }, AUTO_ADVANCE_DELAY_MS);
      return () => clearTimeout(timer);
    }

    if (practiceAutoDifficulty === "none" || practiceState.positionIndex === undefined) return;

    const positionIndex = practiceState.positionIndex;
    const timer = setTimeout(() => {
      const card = deck.positions[positionIndex].card;
      const grade = Number(practiceAutoDifficulty) as 1 | 2 | 3 | 4;
      updateCardPerformance(setDeck, positionIndex, card, grade);
      recordAnswer();
      newPractice();
    }, AUTO_ADVANCE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [
    practiceState.phase,
    practiceState.positionIndex,
    sessionStats.mode,
    sessionStats.remainingPositions,
    newPractice,
    setSessionStats,
    practiceAutoDifficulty,
    deck.positions,
    setDeck,
    recordAnswer,
  ]);

  function handleQualityRating(grade: 1 | 2 | 3 | 4) {
    if (practiceState.phase !== "correct" || practiceState.positionIndex === undefined) return;

    const { positionIndex } = practiceState;
    updateCardPerformance(setDeck, positionIndex, deck.positions[positionIndex].card, grade);
    recordAnswer();
    newPractice();
  }

  function startPractice(mode: "anki" | "full") {
    const sessionOverrides: Partial<PracticeSessionStats> = {
      mode,
      remainingPositions: mode === "full" ? deck.positions.map((_, i) => i) : [],
      correct: 0,
      incorrect: 0,
      streak: 0,
      bestStreak: 0,
    };
    setSessionStats((prev) => ({ ...prev, ...sessionOverrides }));
    newPractice(sessionOverrides);
  }

  function skipCard() {
    if (sessionStats.mode === "full" && sessionStats.remainingPositions.length > 0) {
      const remainingPositions = sessionStats.remainingPositions.slice(1);
      setSessionStats((prev) => ({ ...prev, remainingPositions }));
      newPractice({ remainingPositions });
    } else {
      newPractice();
    }
  }

  const ratingEnabled = practiceState.phase === "correct";
  useHotkeys("1", () => handleQualityRating(1), { enabled: ratingEnabled });
  useHotkeys("2", () => handleQualityRating(2), { enabled: ratingEnabled });
  useHotkeys("3", () => handleQualityRating(3), { enabled: ratingEnabled });
  useHotkeys("4", () => handleQualityRating(4), { enabled: ratingEnabled });
  useHotkeys("space", () => skipCard(), { enabled: practiceState.phase === "incorrect" });

  const offPosition = !!practiceState.currentFen && currentFen !== practiceState.currentFen;

  return (
    <>
      <Tabs
        h="100%"
        orientation="vertical"
        placement="right"
        value={tab}
        onChange={(v) => setTab(v!)}
        style={{ display: "flex" }}
      >
        <Tabs.List>
          <Tabs.Tab value="train">{t("Board.Practice.Train")}</Tabs.Tab>
          <Tabs.Tab value="build">{t("Board.Practice.Build")}</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="train" style={{ overflow: "hidden" }}>
          <Stack p="sm" gap="md">
            {stats.total === 0 && <NoPositionsAlert onGoToBuild={() => setTab("build")} />}
            {syncMessage && (
              <DeckSyncAlert
                added={syncMessage.added}
                removed={syncMessage.removed}
                onClose={() => setSyncMessage(null)}
              />
            )}

            {stats.total > 0 && (
              <>
                <PracticeProgress stats={stats} />
                <DeckStats stats={stats} />

                {(practiceState.phase !== "idle" ||
                  sessionStats.correct > 0 ||
                  sessionStats.incorrect > 0) && <SessionStats sessionStats={sessionStats} />}

                {practiceState.phase === "idle" && (
                  <Stack gap="sm">
                    {stats.due === 0 && stats.unseen === 0 ? (
                      <AllPracticedPanel nextDue={stats.nextDue} />
                    ) : (
                      <StartPracticeButton
                        count={stats.due + stats.unseen}
                        onClick={() => startPractice("anki")}
                        icon={<IconTarget size={20} />}
                        label={t("Board.Practice.StartPractice")}
                        color="blue"
                      />
                    )}
                    <StartPracticeButton
                      count={deck.positions.length}
                      onClick={() => startPractice("full")}
                      icon={<IconBook size={20} />}
                      label={t("Board.Practice.PracticeFullRepertoire")}
                      color="gray"
                    />
                  </Stack>
                )}

                {practiceState.phase === "waiting" && (
                  <WaitingPanel
                    offPosition={offPosition}
                    onGoBack={() => {
                      goToMove(findFen(practiceState.currentFen!, root));
                      setInvisible(true);
                    }}
                    onStop={resetToIdle}
                  />
                )}

                {practiceState.phase === "correct" && sessionStats.mode !== "full" && (
                  <QualityRatingPanel
                    onRate={handleQualityRating}
                    card={
                      practiceState.positionIndex !== undefined
                        ? deck.positions[practiceState.positionIndex].card
                        : undefined
                    }
                    timeTaken={practiceState.timeTaken}
                  />
                )}

                {practiceState.phase === "incorrect" && (
                  <IncorrectPanel answer={practiceState.answer} onNext={skipCard} />
                )}

                <Divider />

                <Group gap="xs">
                  <Button variant="subtle" size="xs" onClick={() => setPositionsOpen(true)}>
                    {t("Board.Practice.ShowAll")}
                  </Button>
                  <Button variant="subtle" size="xs" onClick={() => setLogsOpen(true)}>
                    {t("Board.Practice.ShowLogs")}
                  </Button>
                  <Button variant="subtle" size="xs" color="red" onClick={() => toggleResetModal()}>
                    {t("Common.Reset")}
                  </Button>
                </Group>
              </>
            )}
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="build" style={{ overflow: "hidden" }}>
          <RepertoireInfo />
        </Tabs.Panel>
      </Tabs>

      <ConfirmModal
        title={t("Board.Practice.Reset.Title")}
        description={t("Board.Practice.Reset.Description", { name: tabFile?.name })}
        opened={resetModal}
        onClose={toggleResetModal}
        onConfirm={() => {
          const cards = buildFromTree(root, headers.orientation || "white", headers.start || []);
          setDeck({ positions: cards, logs: [] });
          setPracticeState({ phase: "idle" });
          setPracticePath(null);
          setInvisible(false);
          setShowComments(true);
          setEvalOpen(true);
          setSessionStats({
            mode: "anki",
            remainingPositions: [],
            correct: 0,
            incorrect: 0,
            streak: 0,
            bestStreak: 0,
          });
          toggleResetModal();
        }}
        confirmLabel={t("Common.Reset")}
      />
      {positionsOpen && (
        <PositionsModal open={positionsOpen} setOpen={setPositionsOpen} deck={deck} />
      )}
      <LogsModal open={logsOpen} setOpen={setLogsOpen} logs={deck.logs} />
    </>
  );
}

export default PracticePanel;
