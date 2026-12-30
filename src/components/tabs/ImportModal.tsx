import {
  Button,
  Checkbox,
  Divider,
  FileInput,
  Group,
  Modal,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
} from "@mantine/core";
import { useWindowEvent } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { useLoaderData } from "@tanstack/react-router";
import { resolve, tempDir } from "@tauri-apps/api/path";
import { open } from "@tauri-apps/plugin-dialog";
import { exists, mkdir, readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { makeFen, parseFen } from "chessops/fen";
import { useAtomValue, useStore } from "jotai";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { match } from "ts-pattern";
import { commands } from "@/bindings";
import {
  addRecentFileAtom,
  boardEditingFamily,
  currentTabAtom,
  sessionsAtom,
  tabsAtom,
} from "@/state/atoms";
import { parsePGN } from "@/utils/chess";
import { chessopsError } from "@/utils/chessops";
import { createFile, openFile } from "@/utils/files";
import { getGameFromUrl } from "@/utils/import";
import { importImage } from "@/utils/importImage";
import { getLichessStudy, parseLichessStudyId, sanitizeFilename } from "@/utils/lichess/study";
import { finishTabImport, isInTempDir, type Tab } from "@/utils/tabs";
import { defaultTree, getGameName } from "@/utils/treeReducer";
import { unwrap } from "@/utils/unwrap";
import GenericCard from "../common/GenericCard";
import ImportImageButton from "../common/ImportImageButton";
import type { FileMetadata, FileType } from "../files/file";
import { getHomePaste } from "./homePaste";

type ImportType = "PGN" | "Link" | "FEN" | "Study";

const FILE_TYPES = [
  { label: "Files.FileType.Game", value: "game" },
  { label: "Files.FileType.Repertoire", value: "repertoire" },
  { label: "Files.FileType.Tournament", value: "tournament" },
  { label: "Files.FileType.Puzzle", value: "puzzle" },
  { label: "Files.FileType.Other", value: "other" },
] as const;

export default function ImportModal({
  openModal,
  setOpenModal,
  setTabs,
  setActiveTab,
}: {
  openModal: boolean;
  setOpenModal: React.Dispatch<React.SetStateAction<boolean>>;
  setTabs: React.Dispatch<React.SetStateAction<Tab[]>>;
  setActiveTab: React.Dispatch<React.SetStateAction<string | null>>;
}) {
  const { t } = useTranslation();
  const [pgn, setPgn] = useState("");
  const [fen, setFen] = useState("");
  const [file, setFile] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [importType, setImportType] = useState<ImportType>("PGN");
  const [filetype, setFiletype] = useState<FileType>("game");
  const [loading, setLoading] = useState(false);
  const importTab = useAtomValue(currentTabAtom);
  const [fenError, setFenError] = useState("");

  const [save, setSave] = useState(false);
  const [filename, setFilename] = useState("");
  const [error, setError] = useState("");
  const { documentDir } = useLoaderData({ from: "/" });
  const store = useStore();
  const [studyInput, setStudyInput] = useState("");
  const sessions = useAtomValue(sessionsAtom);
  const lichessToken = sessions.find((s) => s.lichess?.accessToken)?.lichess?.accessToken;

  async function importLichessStudy() {
    const studyId = parseLichessStudyId(studyInput);
    if (!studyId) {
      setError(t("Import.Study.InvalidUrl"));
      return;
    }
    const chapters = await getLichessStudy(studyId, lichessToken);
    if (chapters.length === 0) {
      setError(t("Import.Study.NoChapters"));
      return;
    }
    const dir = await resolve(documentDir, sanitizeFilename(chapters[0].studyName));
    if (!(await exists(dir))) {
      await mkdir(dir, { recursive: true });
    }
    let imported = 0;
    const skipped: string[] = [];
    for (const chapter of chapters) {
      const result = await createFile({
        filename: sanitizeFilename(chapter.chapterName),
        filetype: "repertoire",
        pgn: chapter.pgn,
        dir,
        source: {
          kind: "lichess-study",
          studyId: chapter.studyId,
          chapterId: chapter.chapterId,
          importedAt: Date.now(),
        },
      });
      if (result.isErr) skipped.push(chapter.chapterName);
      else imported++;
    }
    notifications.show({
      color: skipped.length ? "yellow" : "green",
      title: chapters[0].studyName,
      message: t("Import.Study.Result", { imported, skipped: skipped.length }),
    });
    setStudyInput("");
    setOpenModal(false);
  }

  function selectImportType(type: ImportType) {
    if (!loading) setImportType(type);
  }

  function openPosition(position: string, editingMode: boolean) {
    const res = parseFen(position.trim());
    if (res.isErr) {
      setFenError(chessopsError(res.error));
      return;
    }
    setFenError("");
    const parsedFen = makeFen(res.value);
    const currentTab = store.get(tabsAtom).find((tab) => tab.value === importTab?.value);
    if (!currentTab || currentTab.type !== "new") return;
    const tree = defaultTree(parsedFen);
    tree.headers.fen = parsedFen;
    store.set(boardEditingFamily(currentTab.value), editingMode);
    setTabs((tabs) =>
      finishTabImport(tabs, currentTab.value, tree, t("Home.Card.AnalysisBoard.Title")),
    );
    setOpenModal(false);
  }

  async function openPgnText(text: string) {
    const tempFile = await resolve(await tempDir(), `import_${Date.now()}.pgn`);
    await writeTextFile(tempFile, text);
    await openFile(tempFile, setTabs, setActiveTab);
  }

  async function openLink(url: string) {
    const tree = await parsePGN(await getGameFromUrl(url));
    setTabs((tabs) => finishTabImport(tabs, importTab.value, tree, getGameName(tree.headers)));
  }

  useWindowEvent("paste", async (event: ClipboardEvent) => {
    if (openModal || loading || importTab?.type !== "new") return;
    const pasted = getHomePaste(event);
    if (!pasted) return;
    event.preventDefault();
    setLoading(true);
    try {
      if (pasted.type === "Image") {
        const id = notifications.show({
          loading: true,
          autoClose: false,
          message: t("Import.Importing"),
        });
        try {
          openPosition(await importImage(pasted.image), true);
        } finally {
          notifications.hide(id);
        }
      } else if (pasted.type === "FEN") openPosition(pasted.text, false);
      else if (pasted.type === "Link") await openLink(pasted.text);
      else await openPgnText(pasted.text);
    } catch (error) {
      notifications.show({ color: "red", title: t("Error.Title"), message: String(error) });
    } finally {
      setLoading(false);
    }
  });

  async function handleSubmit() {
    if (loading) return;
    setLoading(true);
    if (importType === "PGN") {
      if (file || pgn) {
        if (file) {
          let fileInfo: FileMetadata | undefined;
          const count = unwrap(await commands.countPgnGames(file));
          const fileContent = await readTextFile(file);
          const input = unwrap(await commands.readGames(file, 0, 0))[0];
          if (save) {
            const newFile = await createFile({
              filename,
              filetype,
              pgn: fileContent,
              dir: documentDir,
            });
            if (newFile.isErr) {
              setError(newFile.error.message);
              setLoading(false);
              return;
            }
            fileInfo = newFile.value;
          } else {
            fileInfo = {
              type: "file",
              path: file,
              numGames: count,
              name: filename,
              lastModified: Date.now(),
              metadata: {
                type: "game",
                tags: [],
              },
            };
          }
          const tree = await parsePGN(input);
          const originKind = (await isInTempDir(fileInfo.path)) ? "temp_file" : "file";
          setTabs((tabs) =>
            finishTabImport(tabs, importTab.value, tree, getGameName(tree.headers), {
              kind: originKind,
              file: fileInfo,
              gameNumber: 0,
            }),
          );

          if (fileInfo?.path) {
            store.set(addRecentFileAtom, {
              name: fileInfo.name,
              path: fileInfo.path,
              type: fileInfo.metadata.type,
            });
          }
        } else {
          await openPgnText(pgn);
        }
      }
    } else if (importType === "Link") {
      if (!link) {
        setLoading(false);
        return;
      }
      try {
        await openLink(link);
      } catch {
        setLoading(false);
        return;
      }
    } else if (importType === "FEN") {
      openPosition(fen, false);
    } else if (importType === "Study") {
      setError("");
      try {
        await importLichessStudy();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    }
    setLoading(false);
  }

  const Input = match(importType)
    .with("PGN", () => (
      <Stack>
        <div>
          <FileInput
            label={t("Common.PGNFile")}
            description={t("Import.PGN.ClickToSelect")}
            onClick={async () => {
              const selected = (await open({
                multiple: false,

                filters: [
                  {
                    name: t("Common.PGNFile"),
                    extensions: ["pgn"],
                  },
                ],
              })) as string;
              setFile(selected);
              setFilename(
                selected
                  .split(/(\\|\/)/g)
                  .pop()
                  ?.replace(".pgn", "") || "",
              );
            }}
            value={new File([new Blob()], file || "")}
            onChange={(e) => {
              if (e === null) {
                setFile(null);
                setFilename("");
              }
            }}
            disabled={pgn !== ""}
          />
          <Divider pt="xs" label={t("Import.Or")} labelPosition="center" />
          <Textarea
            value={pgn}
            disabled={file !== null}
            onChange={(event) => setPgn(event.currentTarget.value)}
            label={t("Common.PGNGame")}
            data-autofocus
            rows={8}
          />
        </div>

        <Checkbox
          label={t("Import.SaveToCollection")}
          checked={save}
          onChange={(e) => setSave(e.currentTarget.checked)}
        />

        {save && (
          <>
            <TextInput
              label={t("Common.Name")}
              placeholder={t("Common.EnterFileName")}
              required
              value={filename}
              onChange={(e) => setFilename(e.currentTarget.value)}
              error={error}
            />

            <Text fz="sm" fw="bold">
              {t("Files.FileType")}
            </Text>

            <SimpleGrid cols={3}>
              {FILE_TYPES.map((v) => (
                <GenericCard
                  key={v.value}
                  id={v.value}
                  isSelected={filetype === v.value}
                  setSelected={setFiletype}
                  Header={<Text ta="center">{t(v.label)}</Text>}
                />
              ))}
            </SimpleGrid>
          </>
        )}
      </Stack>
    ))
    .with("Link", () => (
      <TextInput
        value={link}
        onChange={(event) => setLink(event.currentTarget.value)}
        label={t("Import.GameURL")}
        data-autofocus
        onKeyDown={(e) => {
          if (e.key === "Enter") handleSubmit();
        }}
      />
    ))
    .with("FEN", () => (
      <TextInput
        value={fen}
        onChange={(event) => setFen(event.currentTarget.value)}
        error={fenError}
        label="FEN"
        disabled={loading}
        rightSection={
          <ImportImageButton
            onImport={(fen) => openPosition(fen, true)}
            onLoadingChange={setLoading}
          />
        }
        rightSectionPointerEvents="auto"
        data-autofocus
        onKeyDown={(e) => {
          if (e.key === "Enter") handleSubmit();
        }}
      />
    ))
    .with("Study", () => (
      <Stack>
        <TextInput
          value={studyInput}
          onChange={(event) => setStudyInput(event.currentTarget.value)}
          label={t("Import.Study.Url")}
          description={t(lichessToken ? "Import.Study.LoggedIn" : "Import.Study.NotLoggedIn")}
          placeholder="https://lichess.org/study/..."
          error={error}
          data-autofocus
          onKeyDown={(e) => {
            if (e.key === "Enter") handleSubmit();
          }}
        />
      </Stack>
    ))
    .exhaustive();

  const disabled = match(importType)
    .with("PGN", () => !pgn && !file)
    .with("Link", () => !link)
    .with("FEN", () => !fen)
    .with("Study", () => !studyInput)
    .exhaustive();

  return (
    <Modal
      opened={openModal}
      onClose={() => {
        if (!loading) setOpenModal(false);
      }}
      closeOnEscape={!loading}
      closeOnClickOutside={!loading}
      withCloseButton={!loading}
      title={t("Home.Card.ImportGame.Title")}
    >
      <Group grow mb="sm" style={loading ? { pointerEvents: "none", opacity: 0.6 } : undefined}>
        <GenericCard
          id={"PGN"}
          isSelected={importType === "PGN"}
          setSelected={selectImportType}
          Header={<Text ta="center">PGN</Text>}
        />

        <GenericCard
          id={"Link"}
          isSelected={importType === "Link"}
          setSelected={selectImportType}
          Header={<Text ta="center">{t("Import.Online")}</Text>}
        />

        <GenericCard
          id={"FEN"}
          isSelected={importType === "FEN"}
          setSelected={selectImportType}
          Header={<Text ta="center">FEN</Text>}
        />

        <GenericCard
          id={"Study"}
          isSelected={importType === "Study"}
          setSelected={selectImportType}
          Header={<Text ta="center">{t("Import.Study")}</Text>}
        />
      </Group>

      {Input}

      <Button
        fullWidth
        mt="md"
        radius="md"
        loading={loading}
        disabled={disabled}
        onClick={handleSubmit}
      >
        {loading ? t("Import.Importing") : t("Home.Card.ImportGame.Button")}
      </Button>
    </Modal>
  );
}
