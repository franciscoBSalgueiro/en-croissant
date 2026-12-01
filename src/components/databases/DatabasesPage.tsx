import { Group, Stack, Title } from "@mantine/core";
import { useNavigate } from "@tanstack/react-router";
import { useToggle } from "@mantine/hooks";
import { useAtom } from "jotai";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import useSWR from "swr";
import type { DatabaseInfo } from "@/application/databases/types";
import { commands } from "@/bindings";
import type { SuccessDatabaseInfo } from "@/utils/db";
import {
  databaseConversionStateAtom,
  storedDatabasesDirAtom,
  storedReferenceDbAtom,
} from "@/state/atoms";
import { useActiveDatabaseViewStore } from "@/state/store/database";
import { getDatabases } from "@/utils/db";
import ConfirmModal from "../common/ConfirmModal";
import OpenFolderButton from "../common/OpenFolderButton";
import AddDatabase from "./AddDatabase";
import { DatabaseListPanel } from "./DatabaseListPanel";
import { SelectedDatabasePanel } from "./SelectedDatabasePanel";

export default function DatabasesPage() {
  const { t } = useTranslation();

  const { data: databases, isLoading, mutate } = useSWR("databases", () => getDatabases());

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [referenceDatabase, setReferenceDatabase] = useAtom(storedReferenceDbAtom);
  const [conversionState, setConversionState] = useAtom(databaseConversionStateAtom);
  const selectedDatabase = useMemo(
    () => (databases ?? []).find((db) => db.file === selected) ?? null,
    [databases, selected],
  );
  const [databaseDir] = useAtom(storedDatabasesDirAtom);
  const setActiveDatabase = useActiveDatabaseViewStore((store) => store.setDatabase);
  const navigate = useNavigate();

  const isReference = referenceDatabase === selectedDatabase?.file;

  const [deleteModal, toggleDeleteModal] = useToggle();

  function changeReferenceDatabase(database: DatabaseInfo) {
    if (database.type !== "success") return;
    setReferenceDatabase((current) => (current === database.file ? null : database.file));
  }

  function openDatabase(item: SuccessDatabaseInfo) {
    navigate({
      to: "/databases/$databaseId",
      params: {
        databaseId: item.title,
      },
    });
    setActiveDatabase(item);
  }

  function deleteSelectedDatabase() {
    if (!selectedDatabase) return;
    commands.deleteDatabase(selectedDatabase.file).then((result) => {
      if (result.status !== "ok") return;
      setReferenceDatabase((current) => (current === selectedDatabase.file ? null : current));
      mutate();
      setSelected(null);
    });
    toggleDeleteModal();
  }

  return (
    <Stack h="100%">
      <ConfirmModal
        title={t("Databases.Delete.Title")}
        description={t("Databases.Delete.Message")}
        opened={deleteModal}
        onClose={toggleDeleteModal}
        onConfirm={deleteSelectedDatabase}
      />

      <AddDatabase
        databases={databases ?? []}
        opened={open}
        setOpened={setOpen}
        setLoading={(next) => {
          const value = typeof next === "function" ? next(conversionState.inProgress) : next;
          setConversionState((prev) => ({
            ...prev,
            inProgress: value,
            ...(value
              ? {}
              : {
                  totalGames: 0,
                  elapsedSeconds: 0,
                  targetDatabasePath: null,
                  targetDatabaseTitle: null,
                  sourceFileName: null,
                }),
          }));
        }}
        disableLocalConversion={conversionState.inProgress}
        setDatabases={mutate}
      />

      <Group align="baseline" pl="lg" py="sm">
        <Title>{t("Databases.Title")}</Title>
        <OpenFolderButton base="Database" folder={databaseDir} />
      </Group>

      <Group grow flex={1} style={{ overflow: "hidden" }} align="start" px="md" pb="md">
        <DatabaseListPanel
          databases={databases ?? []}
          isLoading={isLoading}
          search={search}
          onSearchChange={setSearch}
          onAdd={() => setOpen(true)}
          conversionState={conversionState}
          selectedTitle={selectedDatabase?.filename ?? null}
          referenceDatabase={referenceDatabase}
          onSelect={setSelected}
          onOpenDatabase={openDatabase}
          onChangeReference={changeReferenceDatabase}
        />
        <SelectedDatabasePanel
          selectedDatabase={selectedDatabase}
          isReference={isReference}
          changeReferenceDatabase={changeReferenceDatabase}
          setReferenceDatabase={setReferenceDatabase}
          conversionState={conversionState}
          setConversionState={setConversionState}
          mutate={mutate}
          setSelected={setSelected}
          onToggleDelete={toggleDeleteModal}
        />
      </Group>
    </Stack>
  );
}
