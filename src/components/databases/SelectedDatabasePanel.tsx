import {
  Alert,
  Button,
  Center,
  Checkbox,
  Divider,
  Group,
  Paper,
  ScrollArea,
  Stack,
  Text,
  Textarea,
  TextInput,
  ThemeIcon,
  Title,
} from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { Link } from "@tanstack/react-router";
import { IconArrowRight, IconDatabase, IconPlus } from "@tabler/icons-react";
import { basename } from "@tauri-apps/api/path";
import { open as openDialog, save } from "@tauri-apps/plugin-dialog";
import { exists } from "@tauri-apps/plugin-fs";
import { useSWRConfig } from "swr";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DatabaseInfo } from "@/application/databases/types";
import { databaseMaintenance } from "@/adapters/tauri/databaseMaintenance";
import type { SuccessDatabaseInfo } from "@/utils/db";
import { tabsAtom } from "@/state/atoms";
import { useAtomValue } from "jotai";
import { useActiveDatabaseViewStore } from "@/state/store/database";
import { formatNumber } from "@/utils/format";
import { unwrap } from "@/utils/unwrap";
import { PlayerSearchInput } from "./PlayerSearchInput";

interface SelectedDatabasePanelProps {
  selectedDatabase: DatabaseInfo | null;
  isReference: boolean;
  changeReferenceDatabase: (database: DatabaseInfo) => void;
  setReferenceDatabase: React.Dispatch<React.SetStateAction<string | null>>;
  conversionState: { inProgress: boolean };
  setConversionState: (
    updater: (prev: {
      inProgress: boolean;
      totalGames: number;
      elapsedSeconds: number;
      targetDatabasePath: string | null;
      targetDatabaseTitle: string | null;
      sourceFileName: string | null;
    }) => {
      inProgress: boolean;
      totalGames: number;
      elapsedSeconds: number;
      targetDatabasePath: string | null;
      targetDatabaseTitle: string | null;
      sourceFileName: string | null;
    },
  ) => void;
  mutate: () => Promise<unknown> | void;
  setSelected: (file: string) => void;
  onToggleDelete: () => void;
}

export function SelectedDatabasePanel({
  selectedDatabase,
  isReference,
  changeReferenceDatabase,
  setReferenceDatabase,
  conversionState,
  setConversionState,
  mutate,
  setSelected,
  onToggleDelete,
}: SelectedDatabasePanelProps) {
  const { t } = useTranslation();

  if (selectedDatabase === null) {
    return (
      <Paper withBorder style={{ borderWidth: 2 }} p="md" h="100%">
        <Center h="100%">
          <Stack align="center" gap="sm">
            <ThemeIcon size={80} radius="100%" variant="light" color="gray">
              <IconDatabase size={40} />
            </ThemeIcon>
            <Text c="dimmed" fw={500} size="lg">
              {t("Databases.NoSelection")}
            </Text>
          </Stack>
        </Center>
      </Paper>
    );
  }

  if (selectedDatabase.type === "error") {
    return (
      <DatabasePanelFrame>
        <Text fz="lg" fw="bold">
          {t("Databases.LoadError.Title")}
        </Text>

        <Text>
          <Text td="underline" span>
            {t("Common.Reason")}:
          </Text>
          {` ${selectedDatabase.error}`}
        </Text>

        <Text>{t("Databases.LoadError.Description")}</Text>
      </DatabasePanelFrame>
    );
  }

  if (selectedDatabase.type === "legacy") {
    return (
      <DatabasePanelFrame>
        <Title order={3}>{selectedDatabase.title}</Title>
        <Alert color="yellow" title={t("Databases.Conversion.Required")}>
          {t("Databases.Conversion.Description")}
        </Alert>
        <Button
          disabled={conversionState.inProgress}
          onClick={() =>
            convertLegacyDatabase({
              file: selectedDatabase.file,
              title: selectedDatabase.title,
              setConversionState,
              setReferenceDatabase,
              mutate,
              setSelected,
            })
          }
        >
          {t("Databases.Conversion.Convert")}
        </Button>
      </DatabasePanelFrame>
    );
  }

  const success: SuccessDatabaseInfo = selectedDatabase;

  return (
    <DatabasePanelFrame>
      <Divider variant="dashed" label={t("Common.GeneralSettings")} />
      <GeneralSettings key={success.filename} selectedDatabase={success} mutate={mutate} />
      <Checkbox
        label={t("Databases.Settings.ReferenceDatabase")}
        checked={isReference}
        onChange={() => {
          changeReferenceDatabase(success);
        }}
      />

      <Divider variant="dashed" label={t("Common.Data")} />
      <Group grow>
        <DatabaseStat label={t("Databases.Card.Games")} value={formatNumber(success.game_count)} />
        <DatabaseStat
          label={t("Databases.Card.Players")}
          value={formatNumber(success.player_count)}
        />
        <DatabaseStat
          label={t("Databases.Settings.Events")}
          value={formatNumber(success.event_count)}
        />
      </Group>

      <div>
        <Button
          component={Link}
          to={`/databases/${success.title}`}
          fullWidth
          variant="default"
          size="lg"
          rightSection={<IconArrowRight size="1rem" />}
        >
          {t("Databases.Settings.Explore")}
        </Button>
      </div>

      <Divider variant="dashed" label={t("Databases.Settings.AdvancedTools")} />
      <AdvancedSettings selectedDatabase={success} reload={mutate} />

      <Divider variant="dashed" label={t("Databases.Settings.Actions")} />
      <DatabaseActions
        selectedDatabase={success}
        conversionState={conversionState}
        setConversionState={setConversionState}
        reload={mutate}
        onToggleDelete={onToggleDelete}
      />
    </DatabasePanelFrame>
  );
}

function DatabasePanelFrame({ children }: { children: React.ReactNode }) {
  return (
    <Paper withBorder style={{ borderWidth: 2 }} p="md" h="100%">
      <ScrollArea h="100%" offsetScrollbars>
        <Stack>{children}</Stack>
      </ScrollArea>
    </Paper>
  );
}

function DatabaseStat({ label, value }: { label: string; value: string }) {
  return (
    <Stack gap={0} justify="center" ta="center">
      <Text size="md" tt="uppercase" fw="bold" c="dimmed">
        {label}
      </Text>
      <Text fw={700} size="lg">
        {value}
      </Text>
    </Stack>
  );
}

async function convertLegacyDatabase({
  file,
  title,
  setConversionState,
  setReferenceDatabase,
  mutate,
  setSelected,
}: {
  file: string;
  title: string;
  setConversionState: SelectedDatabasePanelProps["setConversionState"];
  setReferenceDatabase: SelectedDatabasePanelProps["setReferenceDatabase"];
  mutate: () => Promise<unknown> | void;
  setSelected: (file: string) => void;
}) {
  const stem = file.replace(/\.[^.]+$/, "");
  let destFile = `${stem}.duckdb`;
  let suffix = 1;
  while (await exists(destFile)) {
    destFile = `${stem} (${suffix++}).duckdb`;
  }
  setConversionState((prev) => ({
    ...prev,
    inProgress: true,
    totalGames: 0,
    elapsedSeconds: 0,
    targetDatabasePath: destFile,
    targetDatabaseTitle: title,
    sourceFileName: null,
  }));
  try {
    unwrap(await databaseMaintenance.convertLegacyDatabase(file, destFile));
    setReferenceDatabase((current) => (current === file ? destFile : current));
    await mutate();
    setSelected(destFile);
  } catch {
    // conversion failure surfaces via the refreshed database list; finally resets state
  } finally {
    setConversionState((prev) => ({
      ...prev,
      inProgress: false,
      totalGames: 0,
      elapsedSeconds: 0,
      targetDatabasePath: null,
      targetDatabaseTitle: null,
      sourceFileName: null,
    }));
  }
}

function DatabaseActions({
  selectedDatabase,
  conversionState,
  setConversionState,
  reload,
  onToggleDelete,
}: {
  selectedDatabase: SuccessDatabaseInfo;
  conversionState: { inProgress: boolean };
  setConversionState: SelectedDatabasePanelProps["setConversionState"];
  reload: () => void;
  onToggleDelete: () => void;
}) {
  const { t } = useTranslation();
  const [exportLoading, setExportLoading] = useState(false);

  async function addGames() {
    const selected = await openDialog({
      multiple: true,
      filters: [{ name: "PGN", extensions: ["pgn", "pgn.zst"] }],
    });
    if (!selected) return;

    const files = Array.isArray(selected) ? selected : [selected];
    if (files.length === 0) return;

    const firstFileName = await basename(files[0]);
    const sourceFileName =
      files.length > 1 ? `${firstFileName} (+${files.length - 1})` : firstFileName;
    setConversionState((prev) => ({
      ...prev,
      inProgress: true,
      targetDatabasePath: selectedDatabase.file,
      targetDatabaseTitle: selectedDatabase.title,
      sourceFileName,
    }));
    try {
      await databaseMaintenance.convertPgn(files, selectedDatabase.file, null, "", null);
      reload();
    } finally {
      setConversionState((prev) => ({
        ...prev,
        inProgress: false,
        totalGames: 0,
        elapsedSeconds: 0,
        targetDatabasePath: null,
        targetDatabaseTitle: null,
        sourceFileName: null,
      }));
    }
  }

  async function exportPgn() {
    const destFile = await save({
      filters: [{ name: "PGN", extensions: ["pgn"] }],
    });
    if (!destFile) return;
    setExportLoading(true);
    try {
      unwrap(await databaseMaintenance.exportToPgn(selectedDatabase.file, destFile));
    } finally {
      setExportLoading(false);
    }
  }

  return (
    <Group justify="space-between">
      <Group>
        <Button variant="default" rightSection={<IconPlus size="1rem" />} onClick={addGames}>
          {t("Databases.Settings.AddGames")}
        </Button>
        <Button
          rightSection={<IconArrowRight size="1rem" />}
          variant="default"
          loading={exportLoading}
          onClick={exportPgn}
        >
          {t("Databases.Settings.ExportPGN")}
        </Button>
      </Group>
      <Button onClick={onToggleDelete} color="red" disabled={conversionState.inProgress}>
        {t("Common.Delete")}
      </Button>
    </Group>
  );
}

function GeneralSettings({
  selectedDatabase,
  mutate,
}: {
  selectedDatabase: SuccessDatabaseInfo;
  mutate: () => void;
}) {
  const { t } = useTranslation();

  const [title, setTitle] = useState(selectedDatabase.title);
  const [description, setDescription] = useState(selectedDatabase.description);

  const [debouncedTitle] = useDebouncedValue(title, 300);
  const [debouncedDescription] = useDebouncedValue(description, 300);

  useEffect(() => {
    databaseMaintenance
      .editDbInfo(selectedDatabase.file, debouncedTitle ?? null, debouncedDescription ?? null)
      .then(() => mutate());
  }, [debouncedTitle, debouncedDescription]);

  return (
    <>
      <TextInput
        label={t("Common.Name")}
        value={title}
        onChange={(e) => setTitle(e.currentTarget.value)}
        error={title === "" && t("Common.RequireName")}
      />
      <Textarea
        label={t("Common.Description")}
        value={description}
        onChange={(e) => setDescription(e.currentTarget.value)}
      />
    </>
  );
}

function AdvancedSettings({
  selectedDatabase,
  reload,
}: {
  selectedDatabase: DatabaseInfo;
  reload: () => void;
}) {
  return (
    <Stack>
      <PlayerMerger selectedDatabase={selectedDatabase} />
      <DuplicateRemover selectedDatabase={selectedDatabase} reload={reload} />
      <DatabaseCompactor
        key={selectedDatabase.file}
        selectedDatabase={selectedDatabase}
        reload={reload}
      />
    </Stack>
  );
}

function DatabaseCompactor({
  selectedDatabase,
  reload,
}: {
  selectedDatabase: DatabaseInfo;
  reload: () => void;
}) {
  const { t } = useTranslation();
  const tabs = useAtomValue(tabsAtom);
  const hasOpenGames = tabs.some(
    (tab) =>
      tab.gameOrigin.kind === "database" && tab.gameOrigin.database === selectedDatabase.file,
  );
  const { mutate } = useSWRConfig();
  const clearSelectedGame = useActiveDatabaseViewStore((store) => store.setGamesSelectedGame);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <Stack>
      <Text fz="lg" fw="bold">
        {t("Databases.Settings.Compact")}
      </Text>
      <Text fz="sm">{t("Databases.Settings.Compact.Desc")}</Text>
      {hasOpenGames && (
        <Text size="sm" c="dimmed">
          {t("Databases.Settings.Compact.CloseGames")}
        </Text>
      )}
      {error && <Alert color="red">{error}</Alert>}
      <Group>
        <Button
          loading={loading}
          disabled={hasOpenGames}
          onClick={async () => {
            setLoading(true);
            setError(null);
            try {
              const result = await databaseMaintenance.compactDatabase(selectedDatabase.file);
              if (result.status === "error") {
                setError(result.error);
                return;
              }
              clearSelectedGame(undefined);
              await mutate(
                (key) => Array.isArray(key) && key.includes(selectedDatabase.file),
                undefined,
                { revalidate: true },
              );
              reload();
            } catch (error) {
              setError(String(error));
            } finally {
              setLoading(false);
            }
          }}
        >
          {t("Databases.Settings.Compact")}
        </Button>
      </Group>
    </Stack>
  );
}

function PlayerMerger({ selectedDatabase }: { selectedDatabase: DatabaseInfo }) {
  const { t } = useTranslation();

  const [player1, setPlayer1] = useState<string | undefined>(undefined);
  const [player2, setPlayer2] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);

  async function mergePlayers() {
    if (player1 === undefined || player2 === undefined) {
      return;
    }
    setLoading(true);
    const res = await databaseMaintenance.mergePlayers(selectedDatabase.file, player1, player2);
    setLoading(false);
    unwrap(res);
  }

  return (
    <Stack>
      <Text fz="lg" fw="bold">
        {t("Databases.Settings.MergePlayers")}
      </Text>
      <Text fz="sm">{t("Databases.Settings.MergePlayers.Desc")}</Text>
      <Group grow>
        <PlayerSearchInput
          label={t("Databases.Player.One")}
          file={selectedDatabase.file}
          value={player1}
          setValue={setPlayer1}
        />
        <Button
          loading={loading}
          onClick={mergePlayers}
          rightSection={<IconArrowRight size="1rem" />}
        >
          {t("Databases.Settings.Merge")}
        </Button>
        <PlayerSearchInput
          label={t("Databases.Player.Two")}
          file={selectedDatabase.file}
          value={player2}
          setValue={setPlayer2}
        />
      </Group>
    </Stack>
  );
}

function DuplicateRemover({
  selectedDatabase,
  reload,
}: {
  selectedDatabase: DatabaseInfo;
  reload: () => void;
}) {
  const { t } = useTranslation();

  const [loading, setLoading] = useState(false);
  return (
    <Stack>
      <Text fz="lg" fw="bold">
        {t("Databases.Settings.BatchDelete")}
      </Text>
      <Text fz="sm">{t("Databases.Settings.BatchDelete.Desc")}</Text>
      <Group>
        <Button
          loading={loading}
          onClick={async () => {
            setLoading(true);
            databaseMaintenance
              .deleteDuplicatedGames(selectedDatabase.file)
              .then(() => {
                setLoading(false);
                reload();
              })
              .catch(() => {
                setLoading(false);
                reload();
              });
          }}
        >
          {t("Databases.Settings.RemoveDup")}
        </Button>

        <Button
          loading={loading}
          onClick={async () => {
            setLoading(true);
            databaseMaintenance
              .deleteEmptyGames(selectedDatabase.file)
              .then(() => {
                setLoading(false);
                reload();
              })
              .catch(() => {
                setLoading(false);
                reload();
              });
          }}
        >
          {t("Databases.Settings.RemoveEmpty")}
        </Button>
      </Group>
    </Stack>
  );
}
