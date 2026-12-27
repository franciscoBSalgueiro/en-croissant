import {
  Accordion,
  ActionIcon,
  Box,
  Divider,
  Group,
  ScrollArea,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import { useToggle } from "@mantine/hooks";
import {
  IconChevronLeft,
  IconChevronRight,
  IconChevronsLeft,
  IconChevronsRight,
  IconPlus,
} from "@tabler/icons-react";
import { useAtom, useAtomValue, useStore as useAtomStore } from "jotai";
import { use, useState } from "react";
import { useHotkeys } from "react-hotkeys-hook";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";
import { commands } from "@/bindings";
import GameInfo from "@/components/common/GameInfo";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import ConfirmChangesModal from "@/components/tabs/ConfirmChangesModal";
import { currentTabAtom, tabsAtom } from "@/state/atoms";
import { keyMapAtom } from "@/state/keybinds";
import { parsePGN } from "@/utils/chess";
import { formatNumber } from "@/utils/format";
import { deleteGameFromFile, getTabFile, getTabGameNumber } from "@/utils/tabs";
import { unwrap } from "@/utils/unwrap";
import FenSearch from "./FenSearch";
import FileInfo from "./FileInfo";
import GameSelector from "./GameSelector";
import classes from "./InfoPanel.module.css";
import PgnInput from "./PgnInput";
import { getStats } from "@/utils/repertoire";
import useSWR from "swr";
import { getDatabases } from "@/utils/db";
import { useNavigate } from "@tanstack/react-router";
import { useActiveDatabaseViewStore } from "@/state/store/database";

function InfoPanel({ addGame }: { addGame?: () => void }) {
  const store = use(TreeStateContext)!;
  const stats = useStore(store, getStats);
  const headers = useStore(store, (s) => s.headers);
  const [games, setGames] = useState<Map<number, string>>(new Map());
  const currentTab = useAtomValue(currentTabAtom);
  const tabFile = getTabFile(currentTab);
  const gameNumber = getTabGameNumber(currentTab);
  const isReportoire = tabFile?.metadata.type === "repertoire";

  const { t } = useTranslation();

  return (
    <Stack h="100%" gap={0}>
      {currentTab?.gameOrigin.kind === "database" && (
        <DatabaseInfo path={currentTab.gameOrigin.database} id={currentTab.gameOrigin.gameId} />
      )}
      <GameSelectorAccordion games={games} setGames={setGames} addGame={addGame} />
      <ScrollArea pb="sm">
        <FileInfo setGames={setGames} />
        <Stack px="sm" gap="xs">
          <GameInfo
            headers={headers}
            simplified={isReportoire}
            changeTitle={(title: string) => {
              setGames((prev) => {
                const newGames = new Map(prev);
                newGames.set(gameNumber, title);
                return newGames;
              });
            }}
          />
          <FenSearch />
          <PgnInput />

          <Group>
            <Text fz="xs" c="dimmed">
              {t("PgnInput.Variations")}: {stats.leafs}
            </Text>
            <Text fz="xs" c="dimmed">
              {t("PgnInput.MaxDepth")}: {stats.depth}
            </Text>
            <Text fz="xs" c="dimmed">
              {t("PgnInput.TotalMoves")}: {stats.total}
            </Text>
          </Group>
        </Stack>
      </ScrollArea>
    </Stack>
  );
}

function DatabaseInfo({ path, id: _id }: { path: string; id: number }) {
  const { t } = useTranslation();
  const { data: databases, isLoading } = useSWR("databases", () => getDatabases());

  const dbInfo = databases?.find((db) => db.file === path);
  const navigate = useNavigate();
  const setActiveDatabase = useActiveDatabaseViewStore((store) => store.setDatabase);

  if (isLoading || !dbInfo || dbInfo.type !== "success") {
    return null;
  }
  return (
    <Stack gap={0}>
      <Box
        className={classes.databaseCard}
        onClick={async () => {
          await navigate({
            to: "/databases/$databaseId",
            params: {
              databaseId: dbInfo.title,
            },
          });
          setActiveDatabase(dbInfo);
        }}
      >
        <Text tt="uppercase" c="dimmed" fw={700} size="xs">
          {t("Board.Tabs.Database")}
        </Text>
        <Text fw="bold">{dbInfo.title}</Text>
        <Text size="xs" c="dimmed">
          {dbInfo.description}
        </Text>
      </Box>
      <Divider />
    </Stack>
  );
}

function GameSelectorAccordion({
  games,
  setGames,
  addGame,
}: {
  games: Map<number, string>;
  setGames: React.Dispatch<React.SetStateAction<Map<number, string>>>;
  addGame?: () => void;
}) {
  const store = use(TreeStateContext)!;
  const dirty = useStore(store, (s) => s.dirty);
  const setState = useStore(store, (s) => s.setState);
  const [currentTab, setCurrentTab] = useAtom(currentTabAtom);
  const atomStore = useAtomStore();

  const [confirmChanges, toggleConfirmChanges] = useToggle();
  const [tempPage, setTempPage] = useState(0);

  const tabFile = getTabFile(currentTab);
  const gameNumber = getTabGameNumber(currentTab);
  const currentName = games.get(gameNumber) || "Untitled";

  const keyMap = useAtomValue(keyMapAtom);
  const { t } = useTranslation();

  useHotkeys(keyMap.FIRST_GAME.keys, () => goToPage(0), {
    enabled: !!tabFile,
  });

  useHotkeys(keyMap.NEXT_GAME.keys, () => goToPage(gameNumber + 1), {
    enabled: !!tabFile,
  });

  useHotkeys(keyMap.PREVIOUS_GAME.keys, () => goToPage(gameNumber - 1), {
    enabled: !!tabFile,
  });

  useHotkeys(keyMap.LAST_GAME.keys, () => goToPage((tabFile?.numGames ?? 0) - 1), {
    enabled: !!tabFile,
  });

  if (!currentTab || !tabFile) return null;
  const tabId = currentTab.value;
  const filePath = tabFile.path;

  function goToPage(page: number) {
    const numGames = tabFile?.numGames ?? 0;
    if (numGames <= 0) return;
    const target = Math.min(Math.max(page, 0), numGames - 1);
    if (target === gameNumber) return;
    void setPage(target);
  }

  async function setPage(page: number, forced?: boolean) {
    if (confirmChanges && !forced) return;
    if (!forced && dirty) {
      setTempPage(page);
      toggleConfirmChanges();
      return;
    }

    const file = getTabFile(atomStore.get(tabsAtom).find((tab) => tab.value === tabId));
    if (!file) return;
    const data = unwrap(await commands.readGames(file.path, page, page));
    const tree = await parsePGN(data[0]);
    if (atomStore.get(currentTabAtom)?.value !== tabId) return;
    setState(tree);

    setCurrentTab((prev) => {
      if (prev.gameOrigin.kind !== "file" && prev.gameOrigin.kind !== "temp_file") {
        return prev;
      }
      return {
        ...prev,
        gameOrigin: {
          ...prev.gameOrigin,
          gameNumber: page,
        },
      };
    });
  }

  async function deleteGame(index: number) {
    const deleted = await deleteGameFromFile(tabId, filePath, index, (update) =>
      atomStore.set(tabsAtom, update),
    );
    if (deleted) setGames(new Map());
  }

  return (
    <>
      <ConfirmChangesModal
        opened={confirmChanges}
        tab={currentTab}
        getStore={() => store}
        onClose={() => toggleConfirmChanges(false)}
        onConfirm={() => {
          void setPage(tempPage, true);
        }}
      />
      <Accordion
        styles={{
          control: {
            borderBottom: "1px solid var(--mantine-color-default-border)",
          },
          content: { padding: 0 },
        }}
      >
        <Accordion.Item value="game">
          <Accordion.Control>
            <Group justify="space-between" wrap="nowrap" w="100%">
              <Text truncate flex={1}>
                {formatNumber(gameNumber + 1)}. {currentName}
              </Text>
              <Group gap={2} wrap="nowrap">
                <Tooltip label={t("Board.Action.FirstGame")}>
                  <ActionIcon
                    size="sm"
                    variant="subtle"
                    aria-label={t("Board.Action.FirstGame")}
                    disabled={gameNumber <= 0}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      goToPage(0);
                    }}
                  >
                    <IconChevronsLeft size="0.9rem" />
                  </ActionIcon>
                </Tooltip>
                <Tooltip label={t("Board.Action.PreviousGame")}>
                  <ActionIcon
                    size="sm"
                    variant="subtle"
                    aria-label={t("Board.Action.PreviousGame")}
                    disabled={gameNumber <= 0}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      goToPage(gameNumber - 1);
                    }}
                  >
                    <IconChevronLeft size="0.9rem" />
                  </ActionIcon>
                </Tooltip>
                <Tooltip label={t("Board.Action.NextGame")}>
                  <ActionIcon
                    size="sm"
                    variant="subtle"
                    aria-label={t("Board.Action.NextGame")}
                    disabled={gameNumber >= (tabFile.numGames ?? 0) - 1}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      goToPage(gameNumber + 1);
                    }}
                  >
                    <IconChevronRight size="0.9rem" />
                  </ActionIcon>
                </Tooltip>
                <Tooltip label={t("Board.Action.LastGame")}>
                  <ActionIcon
                    size="sm"
                    variant="subtle"
                    aria-label={t("Board.Action.LastGame")}
                    disabled={gameNumber >= (tabFile.numGames ?? 0) - 1}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      goToPage((tabFile.numGames ?? 0) - 1);
                    }}
                  >
                    <IconChevronsRight size="0.9rem" />
                  </ActionIcon>
                </Tooltip>
              </Group>
              {addGame && (
                <Tooltip label={t("Board.Action.AddGame")}>
                  <ActionIcon
                    size="sm"
                    variant="subtle"
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      addGame();
                    }}
                  >
                    <IconPlus size="0.9rem" />
                  </ActionIcon>
                </Tooltip>
              )}
            </Group>
          </Accordion.Control>
          <Accordion.Panel>
            <Box h="10rem">
              <GameSelector
                games={games}
                setGames={setGames}
                setPage={setPage}
                deleteGame={deleteGame}
                path={filePath}
                activePage={gameNumber || 0}
                total={tabFile.numGames}
              />
            </Box>
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion>
    </>
  );
}
export default InfoPanel;
