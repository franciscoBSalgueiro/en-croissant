import { Badge, Box, Checkbox, Divider, Group, Paper, Stack, Text } from "@mantine/core";
import { useAtom, useAtomValue } from "jotai";
import { useContext, useMemo } from "react";
import { useStore } from "zustand";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import type { ScoreValue } from "@/bindings";
import {
  bestMovesFamily,
  engineLinesFamily,
  mistakeTrainingPhaseAtom,
  showMoveExplanationsAtom,
  showThreatAlertsAtom,
  showVisualExplanationsAtom,
} from "@/state/atoms";
import { getVariationLine } from "@/utils/chess";
import {
  buildLiveExplanationEvidence,
  buildMoveExplanation,
  findThreatsForFen,
  type LiveEngineCandidate,
  validateThreatsWithEngine,
} from "@/utils/explanation";
import { grades } from "@/utils/review";
import { getNodeAtPath } from "@/utils/treeReducer";
import MistakeTrainer from "./MistakeTrainer";

function firstCandidate(
  moves: Map<number, { pv: string[]; score: ScoreValue }[]>,
): LiveEngineCandidate | undefined {
  return Array.from(moves.entries()).sort((a, b) => a[0] - b[0])[0]?.[1]?.[0];
}

function primaryCandidates(
  moves: Map<number, { pv: string[]; score: ScoreValue }[]>,
): LiveEngineCandidate[] {
  return Array.from(moves.entries()).sort((a, b) => a[0] - b[0])[0]?.[1] ?? [];
}

function AnalysisCoach() {
  const store = useContext(TreeStateContext)!;
  const root = useStore(store, (s) => s.root);
  const position = useStore(store, (s) => s.position);
  const moves = useMemo(() => getVariationLine(root, position), [root, position]);
  const parentMoves = useMemo(() => moves.slice(0, -1), [moves]);
  const liveCurrent = useAtomValue(bestMovesFamily({ fen: root.fen, gameMoves: moves }));
  const liveParent = useAtomValue(bestMovesFamily({ fen: root.fen, gameMoves: parentMoves }));
  const rawCurrentLines = useAtomValue(engineLinesFamily({ fen: root.fen, gameMoves: moves }));
  const [showExplanations, setShowExplanations] = useAtom(showMoveExplanationsAtom);
  const [showVisuals, setShowVisuals] = useAtom(showVisualExplanationsAtom);
  const [showThreats, setShowThreats] = useAtom(showThreatAlertsAtom);
  const trainingPhase = useAtomValue(mistakeTrainingPhaseAtom);

  const currentNode = useMemo(() => getNodeAtPath(root, position), [root, position]);
  const parentNode = useMemo(
    () => (position.length ? getNodeAtPath(root, position.slice(0, -1)) : undefined),
    [root, position],
  );
  const explanation = useMemo(() => {
    if (!showExplanations || trainingPhase === "guess") return null;
    const stored = buildMoveExplanation(parentNode, currentNode);
    if (!parentNode) return stored;
    if (stored && currentNode.explanation) return stored;
    const parentBest = firstCandidate(liveParent);
    if (parentBest) {
      const liveEvidence = buildLiveExplanationEvidence(
        parentNode,
        currentNode,
        parentBest,
        firstCandidate(liveCurrent),
      );
      const live = liveEvidence
        ? buildMoveExplanation(parentNode, currentNode, liveEvidence)
        : null;
      if (live) return live;
    }
    return stored;
  }, [showExplanations, trainingPhase, parentNode, currentNode, liveParent, liveCurrent]);
  const threats = useMemo(() => {
    if (!showThreats || trainingPhase === "guess") return [];
    const tactical = findThreatsForFen(currentNode.fen);
    return validateThreatsWithEngine(currentNode.fen, tactical, primaryCandidates(rawCurrentLines));
  }, [showThreats, trainingPhase, currentNode.fen, rawCurrentLines]);

  return (
    <Paper withBorder p="xs" pr="sm" style={{ flexShrink: 0 }}>
      <Stack gap="xs">
        <Group gap="md">
          <Checkbox
            size="xs"
            label="Show explanations"
            checked={showExplanations}
            onChange={(event) => setShowExplanations(event.currentTarget.checked)}
          />
          <Checkbox
            size="xs"
            label="Visual explanations"
            checked={showVisuals}
            onChange={(event) => setShowVisuals(event.currentTarget.checked)}
          />
          <Checkbox
            size="xs"
            label="Threat alerts"
            checked={showThreats}
            onChange={(event) => setShowThreats(event.currentTarget.checked)}
          />
        </Group>

        <Divider />
        <MistakeTrainer />

        {showExplanations && trainingPhase !== "guess" && (
          <>
            <Divider />
            {explanation ? (
              <Box>
                <Group gap="xs" mb={4}>
                  <Badge
                    size="sm"
                    variant="filled"
                    styles={{
                      root: {
                        backgroundColor: explanation.grade
                          ? grades[explanation.grade].color
                          : "var(--mantine-primary-color-filled)",
                        color: "white",
                      },
                    }}
                  >
                    {explanation.title}
                  </Badge>
                  <Text size="sm" fw={700}>
                    {explanation.played}
                  </Text>
                  {explanation.best && explanation.best !== explanation.played && (
                    <Text size="xs" c="dimmed">
                      Best: {explanation.best}
                    </Text>
                  )}
                </Group>
                <Text size="sm" lh={1.45}>
                  {explanation.text}
                </Text>
              </Box>
            ) : (
              <Text size="xs" c="dimmed">
                Play a move or generate a report to see an explanation.
              </Text>
            )}
          </>
        )}

        {showThreats && trainingPhase !== "guess" && (
          <>
            <Divider />
            <Stack gap={2}>
              <Text size="xs" fw={700} c={threats.length ? "orange" : "dimmed"}>
                Threat alerts
              </Text>
              {threats.length ? (
                threats.map((threat) => (
                  <Text key={`${threat.from}${threat.to}${threat.san}`} size="sm">
                    {threat.message}
                  </Text>
                ))
              ) : (
                <Text size="xs" c="dimmed">
                  No immediate mate or material threats detected.
                </Text>
              )}
            </Stack>
          </>
        )}
      </Stack>
    </Paper>
  );
}

export default AnalysisCoach;
