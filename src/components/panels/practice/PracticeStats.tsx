import { Group, Paper, Progress, SimpleGrid, Stack, Text, ThemeIcon, Tooltip } from "@mantine/core";
import { IconCheck, IconFlame, IconTarget, IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { PracticeSessionStats } from "@/state/atoms";

export interface PracticeStatsData {
  total: number;
  practiced: number;
  due: number;
  unseen: number;
}

export function PracticeProgress({ stats }: { stats: PracticeStatsData }) {
  const { t } = useTranslation();

  return (
    <Stack gap={4}>
      <Group justify="space-between">
        <Text fz="xs" fw={500}>
          {t("Board.Practice.Progress")}
        </Text>
        <Text fz="xs" c="dimmed">
          {Math.round((stats.practiced / stats.total) * 100)}%
        </Text>
      </Group>
      <Progress.Root size="sm">
        <Tooltip label={`${t("Board.Practice.Practiced")}: ${stats.practiced}`}>
          <Progress.Section value={(stats.practiced / stats.total) * 100} color="blue" />
        </Tooltip>
        <Tooltip label={`${t("Board.Practice.Due")}: ${stats.due}`}>
          <Progress.Section value={(stats.due / stats.total) * 100} color="yellow" />
        </Tooltip>
        <Tooltip label={`${t("Board.Practice.Unseen")}: ${stats.unseen}`}>
          <Progress.Section value={(stats.unseen / stats.total) * 100} color="gray" />
        </Tooltip>
      </Progress.Root>
    </Stack>
  );
}

export function DeckStats({ stats }: { stats: PracticeStatsData }) {
  const { t } = useTranslation();

  return (
    <SimpleGrid cols={3} spacing="xs">
      <StatCard label={t("Board.Practice.Practiced")} value={stats.practiced} color="blue" />
      <StatCard label={t("Board.Practice.Due")} value={stats.due} color="yellow" />
      <StatCard label={t("Board.Practice.Unseen")} value={stats.unseen} color="dimmed" />
    </SimpleGrid>
  );
}

function StatCard({
  label,
  value,
  color,
}: {
  label: string;
  value: string | number;
  color: string;
}) {
  return (
    <Paper p="xs" withBorder radius="sm">
      <Text fz={10} tt="uppercase" c="dimmed" fw={600}>
        {label}
      </Text>
      <Text fz="lg" fw={700} c={color}>
        {value}
      </Text>
    </Paper>
  );
}

export function SessionStats({ sessionStats }: { sessionStats: PracticeSessionStats }) {
  const { t } = useTranslation();
  const answered = sessionStats.correct + sessionStats.incorrect > 0;

  return (
    <SimpleGrid cols={3} spacing="xs">
      <Paper p="xs" withBorder radius="sm">
        <StatHeader
          icon={<IconCheck size={12} />}
          color="green"
          label={t("Board.Practice.SessionCorrect")}
        />
        <Text fz="lg" fw={700} c="green">
          {sessionStats.correct}
        </Text>
      </Paper>
      <Paper p="xs" withBorder radius="sm">
        <StatHeader
          icon={<IconX size={12} />}
          color="red"
          label={t("Board.Practice.SessionIncorrect")}
        />
        <Text fz="lg" fw={700} c="red">
          {sessionStats.incorrect}
        </Text>
      </Paper>
      <Paper p="xs" withBorder radius="sm">
        <StatHeader
          icon={answered ? <IconTarget size={12} /> : <IconFlame size={12} />}
          color={answered ? "teal" : "orange"}
          label={answered ? t("Board.Practice.Accuracy") : t("Board.Practice.Streak")}
        />
        <Text fz="lg" fw={700} c={answered ? "teal" : "orange"}>
          {answered
            ? `${Math.round((sessionStats.correct / (sessionStats.correct + sessionStats.incorrect)) * 100)}%`
            : sessionStats.streak}
        </Text>
      </Paper>
    </SimpleGrid>
  );
}

function StatHeader({
  icon,
  color,
  label,
}: {
  icon: React.ReactNode;
  color: string;
  label: string;
}) {
  return (
    <Group gap={4} wrap="nowrap">
      <ThemeIcon size="xs" color={color} variant="transparent">
        {icon}
      </ThemeIcon>
      <Text fz={10} tt="uppercase" c="dimmed" fw={600}>
        {label}
      </Text>
    </Group>
  );
}
