import {
  ActionIcon,
  Chip,
  Divider,
  Group,
  Input,
  Tooltip,
} from "@mantine/core";
import { IconFilePlus, IconFolderPlus, IconSearch } from "@tabler/icons-react";
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import { capitalize } from "@/utils/format";
import classes from "./FilesToolbar.module.css";
import type { FileType } from "./file";

const FILE_TYPES: FileType[] = ["game", "repertoire", "tournament", "puzzle", "other"];

export function FilesFilterChips({
  filter,
  setFilter,
}: {
  filter: FileType | null;
  setFilter: (value: FileType | null) => void;
}) {
  const { t } = useTranslation();

  return (
    <>
      <Divider />
      <Group px="xs" py={6} gap={4} wrap="wrap">
        {FILE_TYPES.map((type) => (
          <Chip
            variant="outline"
            key={type}
            size="sm"
            checked={filter === type}
            onChange={(checked) => setFilter(checked ? type : null)}
          >
            {t(`Files.FileType.${capitalize(type)}`)}
          </Chip>
        ))}
      </Group>
    </>
  );
}

export function FilesToolbar({
  search,
  setSearch,
  searchInputRef,
  onCreateFile,
  onCreateDirectory,
}: {
  search: string;
  setSearch: (value: string) => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  onCreateFile: () => void;
  onCreateDirectory: () => void;
}) {
  const { t } = useTranslation();

  return (
    <>
      <Group p="xs" gap="xs">
        <Input
          size="sm"
          className={classes.searchInput}
          leftSection={<IconSearch size="1rem" />}
          placeholder={t("Common.Search")}
          value={search}
          onChange={(e) => setSearch(e.currentTarget.value)}
          ref={searchInputRef}
          onKeyDown={(event) => {
            if (event.key === "f" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
            }
            if (event.key === "Escape") {
              setSearch("");
              searchInputRef.current?.blur();
            }
          }}
        />
        <Tooltip label={t("Files.CreateFile.Title")}>
          <ActionIcon variant="default" size="lg" onClick={onCreateFile}>
            <IconFilePlus size="1rem" />
          </ActionIcon>
        </Tooltip>
        <Tooltip label={t("Files.CreateDirectory.Title")}>
          <ActionIcon variant="default" size="lg" onClick={onCreateDirectory}>
            <IconFolderPlus size="1rem" />
          </ActionIcon>
        </Tooltip>
      </Group>
      <Divider />
    </>
  );
}
