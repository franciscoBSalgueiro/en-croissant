import {
  ActionIcon,
  Badge,
  Card,
  Divider,
  Group,
  Modal,
  SimpleGrid,
  Stack,
  Text,
} from "@mantine/core";
import { IconArrowRight } from "@tabler/icons-react";
import { useContext } from "react";
import { useTranslation } from "react-i18next";
import { formatDate } from "ts-fsrs";
import { useStore } from "zustand";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import type { PracticeData } from "@/state/atoms";
import { findFen, getNodeAtPath } from "@/utils/treeReducer";

function MoveLabel({ halfMoves, san }: { halfMoves: number; san?: string | null }) {
  return (
    <Text>
      {Math.floor(halfMoves / 2) + 1}
      {halfMoves % 2 === 0 ? ". " : "... "}
      {san}
    </Text>
  );
}

function LogHeader({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <Stack>
      <Text tt="uppercase" fw="bold" fz="sm">
        {label}
      </Text>
      {value}
    </Stack>
  );
}

function PositionStatusBadge({ card }: { card: PracticeData["positions"][number]["card"] }) {
  const { t } = useTranslation();

  if (card.reps === 0) {
    return <Badge color="gray">{t("Board.Practice.Unseen")}</Badge>;
  }
  if (card.due < new Date()) {
    return <Badge color="yellow">{t("Board.Practice.Due")}</Badge>;
  }
  return <Badge color="blue">{t("Board.Practice.Practiced")}</Badge>;
}

function RatingBadge({ rating }: { rating: number }) {
  const { t } = useTranslation();

  const labels: Record<number, { color: string; label: string }> = {
    1: { color: "red", label: t("Board.Practice.Again") },
    2: { color: "orange", label: t("Board.Practice.Hard") },
    3: { color: "blue", label: t("Board.Practice.Good") },
    4: { color: "green", label: t("Board.Practice.Easy") },
  };
  const { color, label } = labels[rating] ?? labels[4];

  return <Badge color={color}>{label}</Badge>;
}

function Frame({
  open,
  setOpen,
  title,
  children,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Modal opened={open} onClose={() => setOpen(false)} size="xl" title={<b>{title}</b>}>
      {children}
    </Modal>
  );
}

export function PositionsModal({
  open,
  setOpen,
  deck,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  deck: PracticeData;
}) {
  const { t } = useTranslation();
  const store = useContext(TreeStateContext)!;
  const root = useStore(store, (s) => s.root);
  const goToMove = useStore(store, (s) => s.goToMove);

  return (
    <Frame open={open} setOpen={setOpen} title={t("Board.Practice.Positions")}>
      {deck.positions.length === 0 && <Text>{t("Board.Practice.NoPositionsYet")}</Text>}
      <SimpleGrid cols={2}>
        {deck.positions.map((c) => {
          const position = findFen(c.fen, root);
          const node = getNodeAtPath(root, position);
          return (
            <Card key={c.fen}>
              <MoveLabel halfMoves={node.halfMoves} san={c.answer} />
              <Divider my="xs" />
              <Group justify="space-between">
                <LogHeader
                  label={t("Board.Practice.Status")}
                  value={<PositionStatusBadge card={c.card} />}
                />
                <LogHeader
                  label={t("Board.Practice.Due")}
                  value={<Text>{formatDate(c.card.due)}</Text>}
                />
                <ActionIcon
                  variant="subtle"
                  onClick={() => {
                    goToMove(position);
                    setOpen(false);
                  }}
                >
                  <IconArrowRight />
                </ActionIcon>
              </Group>
            </Card>
          );
        })}
      </SimpleGrid>
    </Frame>
  );
}

export function LogsModal({
  open,
  setOpen,
  logs,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  logs: PracticeData["logs"];
}) {
  const { t } = useTranslation();
  const store = useContext(TreeStateContext)!;
  const root = useStore(store, (s) => s.root);
  const goToMove = useStore(store, (s) => s.goToMove);

  return (
    <Frame open={open} setOpen={setOpen} title={t("Board.Practice.Logs")}>
      <SimpleGrid cols={2}>
        {logs.length === 0 && <Text>{t("Board.Practice.NoLogsYet")}</Text>}
        {logs.map((log) => {
          const position = findFen(log.fen, root);
          const node = getNodeAtPath(root, position);

          return (
            <Card key={log.fen}>
              <MoveLabel halfMoves={node.halfMoves} san={node.san} />
              <Divider my="xs" />
              <Group justify="space-between">
                <LogHeader
                  label={t("Board.Practice.Rating")}
                  value={<RatingBadge rating={log.rating} />}
                />
                <LogHeader
                  label={t("Common.Date")}
                  value={<Text>{formatDate(log.review)}</Text>}
                />
                <ActionIcon
                  variant="subtle"
                  onClick={() => {
                    goToMove(position);
                    setOpen(false);
                  }}
                >
                  <IconArrowRight />
                </ActionIcon>
              </Group>
            </Card>
          );
        })}
      </SimpleGrid>
    </Frame>
  );
}
