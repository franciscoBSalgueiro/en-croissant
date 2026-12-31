import { Badge, Box, Checkbox, Divider, Group, Paper, Stack, Text } from "@mantine/core";
import { useAtom } from "jotai";
import { useContext, useMemo } from "react";
import { useStore } from "zustand";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import {
  showMoveExplanationsAtom,
  showThreatAlertsAtom,
  showVisualExplanationsAtom,
} from "@/state/atoms";
import { buildMoveExplanation, findThreatsForFen } from "@/utils/explanation";
import { grades } from "@/utils/review";
import { getNodeAtPath } from "@/utils/treeReducer";

function AnalysisCoach() {
  const store = useContext(TreeStateContext)!;
  const root = useStore(store, (s) => s.root);
  const position = useStore(store, (s) => s.position);
  const [showExplanations, setShowExplanations] = useAtom(showMoveExplanationsAtom);
  const [showVisuals, setShowVisuals] = useAtom(showVisualExplanationsAtom);
  const [showThreats, setShowThreats] = useAtom(showThreatAlertsAtom);

  const currentNode = useMemo(() => getNodeAtPath(root, position), [root, position]);
  const parentNode = useMemo(
    () => (position.length ? getNodeAtPath(root, position.slice(0, -1)) : undefined),
    [root, position],
  );
  const explanation = useMemo(
    () => (showExplanations ? buildMoveExplanation(parentNode, currentNode) : null),
    [showExplanations, parentNode, currentNode],
  );
  const threats = useMemo(
    () => (showThreats ? findThreatsForFen(currentNode.fen) : []),
    [showThreats, currentNode.fen],
  );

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

        {showExplanations && (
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

        {showThreats && (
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
