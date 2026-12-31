import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Divider,
  Group,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import { IconEdit, IconZoomCheck } from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import { useAtom, useSetAtom } from "jotai";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { commands } from "@/bindings";
import { activeTabAtom, tabsAtom } from "@/state/atoms";
import { openFile } from "@/utils/files";
import { capitalize } from "@/utils/format";
import { unwrap } from "@/utils/unwrap";
import GamePreview from "../databases/GamePreview";
import GameSelector from "../panels/info/GameSelector";
import { BatchAnalysisModal } from "./BatchAnalysisModal";
import type { FileMetadata } from "./file";

function FileCard({
  selected,
  games,
  setGames,
  toggleEditModal,
}: {
  selected: FileMetadata;
  games: Map<number, string>;
  setGames: React.Dispatch<React.SetStateAction<Map<number, string>>>;
  toggleEditModal: () => void;
}) {
  const { t } = useTranslation();

  const [, setTabs] = useAtom(tabsAtom);
  const setActiveTab = useSetAtom(activeTabAtom);
  const navigate = useNavigate();

  const [selectedGame, setSelectedGame] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [batchAnalysisOpen, setBatchAnalysisOpen] = useState(false);

  useEffect(() => {
    setPage(0);
  }, [selected]);

  const loadGame = useCallback(async () => {
    const data = unwrap(await commands.readGames(selected.path, page, page));
    setSelectedGame(data[0]);
  }, [selected.path, page]);

  useEffect(() => {
    void loadGame();
  }, [loadGame]);

  async function openGame() {
    await openFile(selected, setTabs, setActiveTab, {
      gameNumber: page,
      pgn: selectedGame || "",
    });
    navigate({ to: "/" });
  }

  return (
    <Stack h="100%">
      <Stack align="center">
        <Text ta="center" fz="xl" fw="bold">
          {selected?.name}
        </Text>
        <Badge>{t(`Files.FileType.${capitalize(selected.metadata.type)}`)}</Badge>
      </Stack>
      <Divider />

      <Group align="center" grow px="xs">
        <Group>
          <Tooltip label={t("Common.Open")}>
            <ActionIcon size="sm" onClick={openGame}>
              <IconZoomCheck />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={t("Files.EditMetadata")}>
            <ActionIcon size="sm" onClick={() => toggleEditModal()}>
              <IconEdit />
            </ActionIcon>
          </Tooltip>
        </Group>
        <Text ta="center" c="dimmed">
          {selected?.numGames} {t("Common.Games")}
        </Text>
        <div />
      </Group>

      <Button
        variant="light"
        size="xs"
        leftSection={<IconZoomCheck size="1rem" stroke={1.5} />}
        disabled={selected.numGames === 0}
        onClick={() => setBatchAnalysisOpen(true)}
      >
        {t("Files.AnalyzeAll", { count: selected.numGames })}
      </Button>

      {batchAnalysisOpen && (
        <BatchAnalysisModal
          file={selected}
          onClose={() => setBatchAnalysisOpen(false)}
          onCompleted={() => void loadGame()}
        />
      )}

      {selectedGame && (
        <>
          <Box h={0} flex={1}>
            <Divider />
            <GameSelector
              setGames={setGames}
              games={games}
              activePage={page}
              path={selected.path}
              setPage={setPage}
              total={selected.numGames}
            />
            <Divider />
          </Box>
          <Box h="55%" px="xs" pb="xs">
            <GamePreview pgn={selectedGame} />
          </Box>
        </>
      )}
    </Stack>
  );
}

export default FileCard;
