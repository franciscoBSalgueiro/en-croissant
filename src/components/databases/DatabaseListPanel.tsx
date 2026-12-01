import {
  ActionIcon,
  Badge,
  Box,
  Center,
  Divider,
  Group,
  Input,
  Loader,
  Paper,
  Rating,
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
import type { DatabaseInfo } from "@/bindings";
import type { DatabaseConversionState } from "@/state/atoms";
import type { SuccessDatabaseInfo } from "@/utils/db";
import { formatBytes, formatNumber } from "@/utils/format";
import GenericCard from "../common/GenericCard";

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

export function DatabaseListPanel({
  databases,
  isLoading,
  search,
  onSearchChange,
  onAdd,
  conversionState,
  selectedTitle,
  referenceDatabase,
  onSelect,
  onOpenDatabase,
  onChangeReference,
}: DatabaseListPanelProps) {
  const { t } = useTranslation();

  const filteredDatabases = filterDatabases(databases, search, conversionState);
  const hasSearch = search.trim().length > 0;

  return (
    <Paper withBorder style={{ borderWidth: 2 }} h="100%">
      <Stack gap={0} h="100%" style={{ overflow: "hidden" }}>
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
            <ActionIcon
              variant="default"
              size="lg"
              onClick={onAdd}
              disabled={conversionState.inProgress}
            >
              <IconPlus size="1rem" />
            </ActionIcon>
          </Tooltip>
        </Group>
        <Divider />
        {conversionState.inProgress && (
          <>
            <Group px="xs" py={6} gap="xs" justify="space-between">
              <Group gap={6}>
                <Loader size="xs" />
                <Text size="sm">
                  {conversionState.sourceFileName || conversionState.targetDatabaseTitle
                    ? `${t("Databases.Add.Convert")}: ${conversionState.sourceFileName ?? conversionState.targetDatabaseTitle}`
                    : t("Databases.Add.Convert")}
                </Text>
              </Group>
              {conversionState.totalGames > 0 && (
                <Text size="xs" c="dimmed">
                  {conversionState.totalGames} games
                  {conversionState.elapsedSeconds > 0
                    ? ` • ${(conversionState.totalGames / conversionState.elapsedSeconds).toFixed(1)} games/s`
                    : ""}
                </Text>
              )}
            </Group>
            <Divider />
          </>
        )}
        <ScrollArea flex={1}>
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing={{ base: "md", md: "sm" }} p="xs">
            {isLoading && (
              <>
                <Skeleton h="8rem" />
                <Skeleton h="8rem" />
                <Skeleton h="8rem" />
              </>
            )}
            {!isLoading &&
              filteredDatabases?.map((item) => (
                <GenericCard
                  id={item.file}
                  key={item.filename}
                  isSelected={selectedTitle === item.filename}
                  setSelected={onSelect}
                  error={item.type === "error" ? item.error : ""}
                  onDoubleClick={() => {
                    if (item.type !== "success") return;
                    onOpenDatabase(item);
                  }}
                  Header={
                    <Group wrap="nowrap" justify="space-between">
                      <Group wrap="nowrap" miw={0}>
                        <IconDatabase size="1.5rem" />
                        <Box miw={0}>
                          <Text fw={500} fz="sm">
                            {item.type !== "error" ? item.title : item.error}
                          </Text>
                          {item.type === "legacy" && (
                            <Badge color="yellow" size="sm">
                              {t("Databases.Conversion.Required")}
                            </Badge>
                          )}
                          <Text size="xs" c="dimmed" style={{ wordWrap: "break-word" }}>
                            {item.type === "error" ? item.file : item.description}
                          </Text>
                        </Box>
                      </Group>
                      <Rating
                        readOnly={item.type !== "success"}
                        value={item.type === "success" && referenceDatabase === item.file ? 1 : 0}
                        count={1}
                        onChange={() => {
                          onChangeReference(item);
                        }}
                      />
                    </Group>
                  }
                  stats={[
                    {
                      label: t("Databases.Card.Games"),
                      value: item.type !== "error" ? formatNumber(item.game_count) : "???",
                    },
                    {
                      label: t("Databases.Card.Storage"),
                      value: item.type !== "error" ? formatBytes(item.storage_size ?? 0) : "???",
                    },
                  ]}
                />
              ))}
          </SimpleGrid>
        </ScrollArea>
        {!isLoading && filteredDatabases.length === 0 && (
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
        )}
      </Stack>
    </Paper>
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

  return visibleDatabases.filter((item) => {
    const values = [
      item.filename,
      item.file,
      item.type !== "error" ? item.title : item.error,
      item.type !== "error" ? item.description : "",
    ];

    return values.some((value) => value.toLowerCase().includes(normalizedSearch));
  });
}
