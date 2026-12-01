import { Center, Paper, Stack, Text, ThemeIcon } from "@mantine/core";
import { IconFileDescription, IconFolder } from "@tabler/icons-react";
import type { Dispatch, SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import FileCard from "./FileCard";
import type { Directory, FileMetadata } from "./file";

export type Entry = FileMetadata | Directory;

import panelClasses from "./FilesSelectedPanel.module.css";

export function FilesSelectedPanel({
  selected,
  games,
  setGames,
  onEdit,
}: {
  selected: Entry | null;
  games: Map<number, string>;
  setGames: Dispatch<SetStateAction<Map<number, string>>>;
  onEdit: () => void;
}) {
  const { t } = useTranslation();

  if (!selected) {
    return (
      <PlaceholderPaper
        icon={<IconFileDescription size={40} />}
        title={t("Files.NoSelection")}
      />
    );
  }

  if (selected.type === "file") {
    return (
      <Paper withBorder className={panelClasses.bordered} pt="md" h="100%">
        <FileCard
          selected={selected}
          games={games}
          setGames={setGames}
          toggleEditModal={onEdit}
        />
      </Paper>
    );
  }

  return <DirectoryPaper directory={selected} />;
}

function DirectoryPaper({ directory }: { directory: Directory }) {
  const count = directory.children.length;

  return (
    <Paper withBorder className={panelClasses.bordered} p="md" h="100%">
      <Center h="100%">
        <Stack align="center" gap="xs">
          <ThemeIcon size={80} radius="100%" variant="light" color="gray">
            <IconFolder size={40} />
          </ThemeIcon>
          <Text fw={600} size="lg">
            {directory.name}
          </Text>
          <Text c="dimmed" size="sm">
            {count === 1 ? "1 item" : `${count} items`}
          </Text>
        </Stack>
      </Center>
    </Paper>
  );
}

function PlaceholderPaper({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <Paper withBorder className={panelClasses.bordered} p="md" h="100%">
      <Center h="100%">
        <Stack align="center" gap="sm">
          <ThemeIcon size={80} radius="100%" variant="light" color="gray">
            {icon}
          </ThemeIcon>
          <Text c="dimmed" fw={500} size="lg">
            {title}
          </Text>
        </Stack>
      </Center>
    </Paper>
  );
}
