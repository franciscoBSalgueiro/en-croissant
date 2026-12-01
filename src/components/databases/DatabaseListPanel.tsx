import {
  ActionIcon,
  Center,
  Divider,
  Group,
  Input,
  Loader,
  Paper,
  ScrollArea,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  ThemeIcon,
  Tooltip,
} from "@mantine/core";
import { IconDatabase, IconPlus, IconSearch } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { DatabaseInfo } from "@/application/databases/types";
import type { DatabaseConversionState } from "@/state/atoms";
import type { SuccessDatabaseInfo } from "@/utils/db";
import DatabaseCard from "./DatabaseCard";

const SKELETON_COUNT = 3;

interface DatabaseListPanelProps {
  databases: DatabaseInfo[];
  isLoading: boolean;
  search: string;
  onSearchChange: (value: string) => void;
  onAdd: () => void;
  conversionState: DatabaseConversionState;
  selectedTitle: string | null;
  referenceDatabase: string | null;
  onSelect: (file: string) => void;
  onOpenDatabase: (item: SuccessDatabaseInfo) => void;
  onChangeReference: (item: DatabaseInfo) => void;
}

export function DatabaseListPanel({ ...props }: DatabaseListPanelProps) {
  const { databases, isLoading, search, conversionState } = props;
  const filteredDatabases = filterDatabases(databases, search, conversionState);
  const hasSearch = search.trim().length > 0;

  return (
    <Paper withBorder style={{ borderWidth: 2 }} h="100%">
      <Stack gap={0} h="100%" style={{ overflow: "hidden" }}>
        <DatabaseSearchBar
          search={search}
          onSearchChange={props.onSearchChange}
          onAdd={props.onAdd}
          disabled={conversionState.inProgress}
        />
        <Divider />
        {conversionState.inProgress && <ConversionProgress state={conversionState} />}
        <ScrollArea flex={1}>
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing={{ base: "md", md: "sm" }} p="xs">
            {isLoading && <LoadingCards />}
            {!isLoading &&
              filteredDatabases.map((item) => (
                <DatabaseCard
                  key={item.filename}
                  item={item}
                  isSelected={props.selectedTitle === item.filename}
                  isReference={props.referenceDatabase === item.file}
                  onSelect={props.onSelect}
                  onOpen={props.onOpenDatabase}
                  onChangeReference={props.onChangeReference}
                />
              ))}
          </SimpleGrid>
        </ScrollArea>
        {!isLoading && filteredDatabases.length === 0 && (
          <EmptyDatabaseState hasSearch={hasSearch} />
        )}
      </Stack>
    </Paper>
  );
}

function DatabaseSearchBar({
  search,
  onSearchChange,
  onAdd,
  disabled,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  onAdd: () => void;
  disabled: boolean;
}) {
  const { t } = useTranslation();

  return (
    <Group p="xs" gap="xs">
      <Input
        size="sm"
        style={{ flexGrow: 1 }}
        leftSection={<IconSearch size="1rem" />}
        placeholder={t("Common.Search")}
        value={search}
        onChange={(e) => onSearchChange(e.currentTarget.value)}
      />
      <Tooltip label={t("Common.AddNew")}>
        <ActionIcon variant="default" size="lg" onClick={onAdd} disabled={disabled}>
          <IconPlus size="1rem" />
        </ActionIcon>
      </Tooltip>
    </Group>
  );
}

function conversionLabel(state: DatabaseConversionState, convertLabel: string): string {
  const subject = state.sourceFileName ?? state.targetDatabaseTitle;
  return subject ? `${convertLabel}: ${subject}` : convertLabel;
}

function throughputLabel(state: DatabaseConversionState): string {
  if (state.totalGames <= 0) return "";
  if (state.elapsedSeconds <= 0) return `${state.totalGames} games`;
  return `${state.totalGames} games • ${(state.totalGames / state.elapsedSeconds).toFixed(1)} games/s`;
}

function ConversionProgress({ state }: { state: DatabaseConversionState }) {
  const { t } = useTranslation();
  const throughput = throughputLabel(state);

  return (
    <>
      <Group px="xs" py={6} gap="xs" justify="space-between">
        <Group gap={6}>
          <Loader size="xs" />
          <Text size="sm">{conversionLabel(state, t("Databases.Add.Convert"))}</Text>
        </Group>
        {throughput && (
          <Text size="xs" c="dimmed">
            {throughput}
          </Text>
        )}
      </Group>
      <Divider />
    </>
  );
}

function LoadingCards() {
  return (
    <>
      {Array.from({ length: SKELETON_COUNT }, (_, index) => (
        <Skeleton key={index} h="8rem" />
      ))}
    </>
  );
}

function EmptyDatabaseState({ hasSearch }: { hasSearch: boolean }) {
  const { t } = useTranslation();

  return (
    <Center h="100%">
      <Stack align="center" gap="sm">
        <ThemeIcon size={64} radius="100%" variant="light" color="gray">
          <IconDatabase size={32} />
        </ThemeIcon>
        <Text c="dimmed" fw={500} ta="center">
          {hasSearch ? t("Common.NoResults") : t("Databases.Empty.NoInstalled")}
        </Text>
        {!hasSearch && (
          <Text c="dimmed" size="sm" ta="center">
            {t("Databases.Empty.AddHint")}
          </Text>
        )}
      </Stack>
    </Center>
  );
}

export function filterDatabases(
  databases: DatabaseInfo[],
  search: string,
  conversionState: DatabaseConversionState,
): DatabaseInfo[] {
  const visibleDatabases = databases.filter((item) => {
    if (!conversionState.inProgress || !conversionState.targetDatabasePath) {
      return true;
    }

    return item.file !== conversionState.targetDatabasePath;
  });

  const normalizedSearch = search.trim().toLowerCase();
  if (!normalizedSearch) {
    return visibleDatabases;
  }

  return visibleDatabases.filter((item) =>
    searchableValues(item).some((value) => value.toLowerCase().includes(normalizedSearch)),
  );
}

function searchableValues(item: DatabaseInfo): string[] {
  if (item.type === "error") return [item.filename, item.file, item.error];
  return [item.filename, item.file, item.title, item.description];
}
