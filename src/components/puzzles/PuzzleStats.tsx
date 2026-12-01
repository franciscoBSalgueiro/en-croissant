import { Badge, Divider, Group, Paper, Text } from "@mantine/core";
import { IconFlame } from "@tabler/icons-react";
import { useAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { hidePuzzleRatingAtom, trackPuzzleTimeAtom } from "@/state/atoms";
import { formatThemeLabel, formatTime } from "@/utils/format";
import type { Puzzle } from "@/utils/puzzles";

export type PuzzleSessionTotals = {
  won: number;
  lost: number;
  totalCompleted: number;
  accuracy: number | null;
  currentStreak: number;
  avgTimeSeconds: number;
};

export function computePuzzleSessionTotals(puzzles: Puzzle[]): PuzzleSessionTotals {
  const won = puzzles.filter((p) => p.completion === "correct");
  const lost = puzzles.filter((p) => p.completion === "incorrect");
  const totalCompleted = won.length + lost.length;

  const accuracy = totalCompleted > 0 ? Math.round((won.length / totalCompleted) * 100) : null;

  let currentStreak = 0;
  for (let i = puzzles.length - 1; i >= 0; i--) {
    if (puzzles[i].completion === "correct") {
      currentStreak++;
    } else if (puzzles[i].completion === "incorrect") {
      break;
    }
  }

  const avgTimeSeconds =
    won.length > 0 ? won.reduce((acc, p) => acc + (p.timeSpent || 0), 0) / won.length / 1000 : 0;

  return {
    won: won.length,
    lost: lost.length,
    totalCompleted,
    accuracy,
    currentStreak,
    avgTimeSeconds,
  };
}

function StatCard({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Paper withBorder p="xs">
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      {children}
    </Paper>
  );
}

export default function PuzzleStats({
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
  const { accuracy, currentStreak, avgTimeSeconds } = computePuzzleSessionTotals(puzzles);

  const ratingText =
    isPuzzleIncomplete && hideRating && puzzle?.rating ? "?" : puzzle?.rating || "-";
  const accuracyText = accuracy !== null ? `${accuracy}%` : "-";
  const accuracyColor = accuracy === null ? "dimmed" : accuracy >= 50 ? "teal" : "orange";

  return (
    <>
      <Group grow>
        <StatCard label={t("Puzzle.Rating")}>
          <Text fw={700} size="lg">
            {ratingText}
          </Text>
        </StatCard>

        {trackTime && (
          <StatCard label={t("Puzzle.Time")}>
            <Text fw={700} size="lg" ff="monospace">
              {formatTime(elapsedTime)}
            </Text>
          </StatCard>
        )}

        <StatCard label={t("Puzzle.Accuracy")}>
          <Text fw={700} size="lg" c={accuracyColor}>
            {accuracyText}
          </Text>
        </StatCard>

        <StatCard label={t("Puzzle.Streak")}>
          <Group gap={2}>
            <Text fw={700} size="lg">
              {currentStreak}
            </Text>
            <IconFlame size={20} color="orange" />
          </Group>
        </StatCard>

        {trackTime && avgTimeSeconds > 0 && (
          <StatCard label={t("Puzzle.AvgTime")}>
            <Text fw={700} size="lg">
              {avgTimeSeconds.toFixed(1)}s
            </Text>
          </StatCard>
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
