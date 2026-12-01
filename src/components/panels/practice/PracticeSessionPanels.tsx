import {
  Alert,
  Badge,
  Button,
  Group,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  ThemeIcon,
  Tooltip,
} from "@mantine/core";
import { IconCheck, IconInfoCircle, IconX } from "@tabler/icons-react";
import dayjs from "dayjs";
import { useTranslation } from "react-i18next";
import { type Card } from "ts-fsrs";
import { formatReviewInterval, getNextReviewTimes } from "@/components/files/opening";
import { formatNumber } from "@/utils/format";
import type { PracticeStatsData } from "./PracticeStats";

export function NoPositionsAlert({ onGoToBuild }: { onGoToBuild: () => void }) {
  const { t } = useTranslation();

  return (
    <Alert icon={<IconInfoCircle />}>
      <Stack gap="xs">
        <Text fz="sm">{t("Board.Practice.NoPositionForTrain1")}</Text>
        <Button variant="light" size="xs" onClick={onGoToBuild}>
          {t("Board.Practice.GoToBuild")}
        </Button>
      </Stack>
    </Alert>
  );
}

export function DeckSyncAlert({
  added,
  removed,
  onClose,
}: {
  added: number;
  removed: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Alert title={t("Board.Practice.DeckSynced")} withCloseButton onClose={onClose}>
      {added > 0 && t("Board.Practice.SyncAdded", { count: added, number: formatNumber(added) })}
      {added > 0 && removed > 0 && " · "}
      {removed > 0 &&
        t("Board.Practice.SyncRemoved", { count: removed, number: formatNumber(removed) })}
    </Alert>
  );
}

export function AllPracticedPanel({ nextDue }: { nextDue: Date | string | number | null }) {
  const { t } = useTranslation();

  return (
    <Paper p="sm" withBorder>
      <Stack gap="xs" align="center">
        <ThemeIcon size="xl" radius="xl" color="green" variant="light">
          <IconCheck size={24} />
        </ThemeIcon>
        <Text ta="center" fw={500}>
          {t("Board.Practice.PracticedAll1")}
        </Text>
        <Text ta="center" fz="sm" c="dimmed">
          {t("Board.Practice.PracticedAll2")} {dayjs(nextDue).format("MMM D, HH:mm")}
        </Text>
      </Stack>
    </Paper>
  );
}

export function StartPracticeButton({
  count,
  onClick,
  icon,
  label,
  color,
}: {
  count: number;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  color: string;
}) {
  return (
    <Button
      size="md"
      variant="light"
      color={color}
      fullWidth
      onClick={onClick}
      leftSection={icon}
      justify="space-between"
      rightSection={
        <Badge size="sm" variant="white" color={color}>
          {count}
        </Badge>
      }
    >
      {label}
    </Button>
  );
}

export function QualityRatingPanel({
  onRate,
  card,
  timeTaken,
}: {
  onRate: (grade: 1 | 2 | 3 | 4) => void;
  card?: Card;
  timeTaken?: number;
}) {
  const { t } = useTranslation();
  const reviewTimes = card ? getNextReviewTimes(card) : null;

  const grades = [
    {
      grade: 1 as const,
      color: "red",
      label: t("Board.Practice.Again"),
      hint: t("Board.Practice.AgainHint"),
    },
    {
      grade: 2 as const,
      color: "orange",
      label: t("Board.Practice.Hard"),
      hint: t("Board.Practice.HardHint"),
    },
    {
      grade: 3 as const,
      color: "blue",
      label: t("Board.Practice.Good"),
      hint: t("Board.Practice.GoodHint"),
    },
    {
      grade: 4 as const,
      color: "green",
      label: t("Board.Practice.Easy"),
      hint: t("Board.Practice.EasyHint"),
    },
  ];

  return (
    <Paper p="sm" withBorder>
      <Stack gap="sm" align="center">
        <Group gap="xs">
          <ThemeIcon size="md" color="green" variant="light" radius="xl">
            <IconCheck size={16} />
          </ThemeIcon>
          <Text fw={500} c="green">
            {t("Board.Practice.Correct")}
          </Text>
          {timeTaken !== undefined && (
            <Text fz="xs" c="dimmed">
              ({(timeTaken / 1000).toFixed(1)}s)
            </Text>
          )}
        </Group>
        <Text fz="sm" c="dimmed">
          {t("Board.Practice.HowDifficult")}
        </Text>
        <SimpleGrid cols={4} spacing="xs" style={{ width: "100%" }}>
          {grades.map(({ grade, color, label, hint }) => (
            <Tooltip key={grade} label={hint}>
              <Button
                color={color}
                variant="light"
                size="compact-md"
                onClick={() => onRate(grade)}
                style={{ height: "auto", padding: "4px 0" }}
              >
                <Stack gap={0} align="center">
                  <Text fz="xs" fw={600}>
                    {label}
                  </Text>
                  <Text fz={10} c="dimmed">
                    {reviewTimes ? formatReviewInterval(reviewTimes[grade]) : ""}
                  </Text>
                </Stack>
              </Button>
            </Tooltip>
          ))}
        </SimpleGrid>
        <Text fz={10} c="dimmed">
          {t("Board.Practice.KeyboardHint")}
        </Text>
      </Stack>
    </Paper>
  );
}

export function WaitingPanel({
  offPosition,
  onGoBack,
  onStop,
}: {
  offPosition: boolean;
  onGoBack: () => void;
  onStop: () => void;
}) {
  const { t } = useTranslation();

  if (offPosition) {
    return (
      <Paper p="sm" withBorder>
        <Stack gap="xs" align="center">
          <Text ta="center" fz="sm" c="dimmed">
            {t("Board.Practice.NotOnPosition")}
          </Text>
          <Button variant="light" size="xs" onClick={onGoBack}>
            {t("Board.Practice.GoBackToPosition")}
          </Button>
        </Stack>
      </Paper>
    );
  }

  return (
    <Paper p="sm" withBorder>
      <Group gap="xs" justify="center">
        <Text ta="center" fz="sm" c="dimmed">
          {t("Board.Practice.MakeYourMove")}
        </Text>
        <Button variant="light" size="compact-xs" color="red" onClick={onStop}>
          {t("Common.Stop")}
        </Button>
      </Group>
    </Paper>
  );
}

export function IncorrectPanel({ answer, onNext }: { answer?: string; onNext: () => void }) {
  const { t } = useTranslation();

  return (
    <Paper p="sm" withBorder>
      <Stack gap="xs" align="center">
        <Group gap="xs">
          <ThemeIcon size="md" color="red" variant="light" radius="xl">
            <IconX size={16} />
          </ThemeIcon>
          <Text fw={500} c="red">
            {t("Common.Incorrect")}
          </Text>
        </Group>
        <Text fz="sm" c="dimmed">
          {t("Board.Practice.CorrectMoveWas", { move: answer })}
        </Text>
        <Button variant="light" size="sm" onClick={onNext}>
          {t("Board.Practice.NextPosition")}
        </Button>
      </Stack>
    </Paper>
  );
}

export type { PracticeStatsData };
