import { Badge, Box, Group, Rating, Text } from "@mantine/core";
import { IconDatabase } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { DatabaseInfo } from "@/application/databases/types";
import type { SuccessDatabaseInfo } from "@/utils/db";
import { formatBytes, formatNumber } from "@/utils/format";
import GenericCard from "../common/GenericCard";

function databaseTitle(item: DatabaseInfo): string {
  return item.type === "error" ? item.error : item.title;
}

function databaseSubtitle(item: DatabaseInfo): string {
  return item.type === "error" ? item.file : item.description;
}

function gameCountLabel(item: DatabaseInfo): string {
  return item.type === "error" ? "???" : formatNumber(item.game_count);
}

function storageSizeLabel(item: DatabaseInfo): string {
  return item.type === "error" ? "???" : formatBytes(item.storage_size ?? 0);
}

export default function DatabaseCard({
  item,
  isSelected,
  isReference,
  onSelect,
  onOpen,
  onChangeReference,
}: {
  item: DatabaseInfo;
  isSelected: boolean;
  isReference: boolean;
  onSelect: (file: string) => void;
  onOpen: (item: SuccessDatabaseInfo) => void;
  onChangeReference: (item: DatabaseInfo) => void;
}) {
  const { t } = useTranslation();

  return (
    <GenericCard
      id={item.file}
      isSelected={isSelected}
      setSelected={onSelect}
      error={item.type === "error" ? item.error : ""}
      onDoubleClick={() => {
        if (item.type === "success") onOpen(item);
      }}
      Header={
        <Group wrap="nowrap" justify="space-between">
          <Group wrap="nowrap" miw={0}>
            <IconDatabase size="1.5rem" />
            <Box miw={0}>
              <Text fw={500} fz="sm">
                {databaseTitle(item)}
              </Text>
              {item.type === "legacy" && (
                <Badge color="yellow" size="sm">
                  {t("Databases.Conversion.Required")}
                </Badge>
              )}
              <Text size="xs" c="dimmed" style={{ wordWrap: "break-word" }}>
                {databaseSubtitle(item)}
              </Text>
            </Box>
          </Group>
          <Rating
            readOnly={item.type !== "success"}
            value={isReference ? 1 : 0}
            count={1}
            onChange={() => onChangeReference(item)}
          />
        </Group>
      }
      stats={[
        { label: t("Databases.Card.Games"), value: gameCountLabel(item) },
        { label: t("Databases.Card.Storage"), value: storageSizeLabel(item) },
      ]}
    />
  );
}
