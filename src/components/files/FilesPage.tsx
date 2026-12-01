import { Center, Divider, Group, Paper, ScrollArea, Stack, Text, Title } from "@mantine/core";
import { useHotkeys, useToggle } from "@mantine/hooks";
import { useLoaderData } from "@tanstack/react-router";
import { readDir, remove } from "@tauri-apps/plugin-fs";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import useSWR from "swr";
import ConfirmModal from "../common/ConfirmModal";
import OpenFolderButton from "../common/OpenFolderButton";
import DirectoryTree, { DragContext } from "./DirectoryTree";
import type { FileMetadata, FileType } from "./file";
import { processEntriesRecursively } from "./file";
import { FilesFilterChips, FilesToolbar } from "./FilesToolbar";
import { FilesSelectedPanel, type Entry } from "./FilesSelectedPanel";
import { CreateDirectoryModal, CreateModal, EditModal } from "./Modals";
import classes from "./FilesPage.module.css";
import { useDirectoryDrag } from "./useDirectoryDrag";

function findEntryByPath(entries: Entry[], path: string): Entry | null {
  for (const entry of entries) {
    if (entry.path === path) {
      return entry;
    }

    if (entry.type === "directory") {
      const child = findEntryByPath(entry.children, path);
      if (child) {
        return child;
      }
    }
  }

  return null;
}

const useFileDirectory = (dir: string) => {
  const { data, error, isLoading, mutate } = useSWR<Entry[]>(["file-directory", dir], async () => {
    const entries = await readDir(dir);
    return processEntriesRecursively(dir, entries);
  });
  return {
    files: data,
    isLoading,
    error,
    mutate,
  };
};

/** Keep the selection pointing at the live tree entry after a refresh. */
function useCanonicalSelection(files: Entry[] | undefined, selected: Entry | null) {
  const [canonical, setCanonical] = useState<Entry | null>(selected);

  useEffect(() => {
    if (!files || !canonical) {
      return;
    }

    const next = findEntryByPath(files, canonical.path);
    if (!next) {
      setCanonical(null);
      return;
    }

    if (next !== canonical) {
      setCanonical(next);
    }
  }, [files, canonical]);

  return [canonical, setCanonical] as const;
}

function FilesPage() {
  const { t } = useTranslation();

  const { documentDir } = useLoaderData({ from: "/files" });
  const { files, isLoading, error, mutate } = useFileDirectory(documentDir);

  const [search, setSearch] = useState("");
  const [games, setGames] = useState<Map<number, string>>(new Map());
  const [filter, setFilter] = useState<FileType | null>(null);
  const [selected, setSelected] = useCanonicalSelection(files, null);

  const [deleteModal, toggleDeleteModal] = useToggle();
  const [createModal, toggleCreateModal] = useToggle();
  const [createDirModal, toggleCreateDirModal] = useToggle();
  const [editModal, toggleEditModal] = useToggle();

  const searchInputRef = useRef<HTMLInputElement>(null);
  const { dragContextValue, dropzoneRef } = useDirectoryDrag(documentDir);

  useHotkeys([
    ["mod+f", () => searchInputRef.current?.focus()],
    [
      "Delete",
      () => {
        if (selected && !deleteModal) {
          toggleDeleteModal();
        }
      },
    ],
  ]);

  useEffect(() => {
    setGames(new Map());
  }, [selected]);

  const requestDelete = useCallback(
    (entry: Entry) => {
      setSelected(entry);
      if (!deleteModal) {
        toggleDeleteModal();
      }
    },
    [deleteModal, toggleDeleteModal, setSelected],
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!selected) {
      return;
    }

    if (selected.type === "directory") {
      await remove(selected.path, { recursive: true });
    } else {
      await remove(selected.path);
      await remove(selected.path.replace(".pgn", ".info")).catch(() => {});
    }

    await mutate();
    toggleDeleteModal();
    setSelected(null);
  }, [selected, mutate, toggleDeleteModal, setSelected]);

  return (
    <Stack h="100%">
      {files && (
        <CreateModal
          opened={createModal}
          setOpened={toggleCreateModal}
          files={files}
          setFiles={mutate}
          setSelected={setSelected}
          selected={selected}
        />
      )}
      <CreateDirectoryModal
        opened={createDirModal}
        setOpened={toggleCreateDirModal}
        mutate={mutate}
        selected={selected}
      />
      {selected && files && selected.type === "file" && (
        <EditModal
          key={selected.name}
          opened={editModal}
          setOpened={toggleEditModal}
          mutate={mutate}
          setSelected={setSelected}
          metadata={selected as FileMetadata}
        />
      )}
      <Group align="baseline" pl="lg" py="sm">
        <Title>{t("Files.Title")}</Title>
        <OpenFolderButton folder={documentDir} />
      </Group>

      <Group grow flex={1} className={classes.overflowHidden} px="md" pb="md">
        <Paper withBorder className={classes.bordered} h="100%">
          <Stack ref={dropzoneRef} gap={0} h="100%" className={classes.overflowHidden}>
            <FilesToolbar
              search={search}
              setSearch={setSearch}
              searchInputRef={searchInputRef}
              onCreateFile={toggleCreateModal}
              onCreateDirectory={toggleCreateDirModal}
            />
            <FilesFilterChips filter={filter} setFilter={setFilter} />
            <Divider />
            <ScrollArea flex={1}>
              <FilesTreeArea
                error={error}
                isLoading={isLoading}
                files={files}
                selected={selected}
                setSelected={setSelected}
                requestDelete={requestDelete}
                search={search}
                filter={filter}
                dragContextValue={dragContextValue}
                refreshDirectory={mutate}
              />
            </ScrollArea>
          </Stack>
        </Paper>

        {selected && (
          <ConfirmModal
            title={t("Files.Delete.Title")}
            description={t("Files.Delete.Message", { fileName: selected.name })}
            opened={deleteModal}
            onClose={toggleDeleteModal}
            onConfirm={handleConfirmDelete}
          />
        )}
        <FilesSelectedPanel
          selected={selected}
          games={games}
          setGames={setGames}
          onEdit={toggleEditModal}
        />
      </Group>
    </Stack>
  );
}

function FilesTreeArea({
  error,
  isLoading,
  files,
  selected,
  setSelected,
  requestDelete,
  search,
  filter,
  dragContextValue,
  refreshDirectory,
}: {
  error: unknown;
  isLoading: boolean;
  files: Entry[] | undefined;
  selected: Entry | null;
  setSelected: (entry: Entry | null) => void;
  requestDelete: (entry: Entry) => void;
  search: string;
  filter: FileType | null;
  dragContextValue: React.ContextType<typeof DragContext>;
  refreshDirectory: () => Promise<unknown>;
}) {
  const { t } = useTranslation();

  if (error) {
    return (
      <Center h="100%">
        <Text c="red">{t("Files.LoadingFailed")}</Text>
      </Center>
    );
  }

  if (isLoading) {
    return (
      <Center h="100%">
        <Text c="dimmed">{t("Common.Loading")}</Text>
      </Center>
    );
  }

  return (
    <DragContext.Provider value={dragContextValue}>
      <DirectoryTree
        files={files}
        refreshDirectory={refreshDirectory}
        selectedFile={selected}
        setSelectedFile={setSelected}
        onRequestDelete={requestDelete}
        search={search}
        filter={filter || ""}
      />
    </DragContext.Provider>
  );
}
export default FilesPage;
