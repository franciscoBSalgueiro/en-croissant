import { Text, Tooltip, UnstyledButton } from "@mantine/core";
import {
  IconChessKnight,
  IconFileImport,
  IconFolder,
  IconFolderOpen,
  IconPuzzle,
  IconTargetArrow,
} from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import dayjs, { type Dayjs } from "dayjs";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { commands } from "@/bindings";
import { FileIcon } from "@/components/files/FileIcon";
import { getStats } from "@/components/files/opening";
import { useOpenFileDialog } from "@/hooks/useOpenFileDialog";
import {
  activeTabAtom,
  deckAtomFamily,
  type RecentFile,
  recentFilesAtom,
  tabsAtom,
} from "@/state/atoms";
import { keyMapAtom } from "@/state/keybinds";
import { openFile } from "@/utils/files";
import type { Tab } from "@/utils/tabs";
import CreateRepertoireModal from "./CreateRepertoireModal";
import ImportModal from "./ImportModal";
import classes from "./NewTabHome.module.css";

function ChessboardIcon({ size }: { size: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <rect
        x="3"
        y="3"
        width="18"
        height="18"
        rx="1.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path d="M7.5 3H12v4.5H7.5zM16.5 3H20q1 0 1 1v3.5h-4.5zM3 7.5h4.5V12H3zM12 7.5h4.5V12H12zM7.5 12H12v4.5H7.5zM16.5 12H21v4.5h-4.5zM3 16.5h4.5V21H4q-1 0-1-1zM12 16.5h4.5V21H12z" />
    </svg>
  );
}

function RecentFileDuePositions({ file }: { file: string }) {
  const [deck] = useAtom(
    deckAtomFamily({
      file,
      game: 0,
    }),
  );

  const { t } = useTranslation();
  const stats = getStats(deck.positions);

  const count = stats.due + stats.unseen;
  if (!count) return null;

  const label = t("Board.Practice.Due");

  return (
    <span className={classes.due} title={`${count} ${label}`}>
      {count} <span className={classes.dueLabel}>{label}</span>
    </span>
  );
}

function recentName(file: RecentFile) {
  const name = file.name.replace(/\.pgn$/i, "").trim();
  return name && name !== "?" ? name : file.path.split(/[\\/]/).pop() || file.name;
}

function formatLastOpened(opened: Dayjs, locale?: string) {
  const now = dayjs();
  for (const unit of ["year", "month", "day", "hour", "minute"] as const) {
    const elapsed = now.diff(opened, unit);
    if (elapsed !== 0) {
      return new Intl.RelativeTimeFormat(locale).format(-elapsed, unit);
    }
  }
  return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(0, "second");
}

function RecentFileRow({
  file,
  duplicateName,
  onOpen,
}: {
  file: RecentFile;
  duplicateName: boolean;
  onOpen: (file: RecentFile) => void;
}) {
  const { i18n } = useTranslation();
  const folder = file.path.split(/[\\/]/).at(-2);
  const opened = dayjs(file.lastOpened);
  return (
    <UnstyledButton
      onClick={() => onOpen(file)}
      title={file.path}
      className={classes.recentFileRow}
    >
      <FileIcon type={file.type} size="1.125rem" stroke={1.75} aria-hidden />
      <span className={classes.fileName}>
        <Text component="span" inherit truncate>
          {recentName(file)}
        </Text>
        {file.type === "repertoire" && <RecentFileDuePositions file={file.path} />}
      </span>
      <span className={classes.folder} data-duplicate={duplicateName || undefined}>
        {folder}
      </span>
      <Tooltip label={opened.format("YYYY-MM-DD HH:mm")}>
        <time className={classes.time} dateTime={opened.format()}>
          {formatLastOpened(opened, i18n.resolvedLanguage)}
        </time>
      </Tooltip>
    </UnstyledButton>
  );
}

export default function NewTabHome({ id }: { id: string }) {
  const { t } = useTranslation();

  const [openModal, setOpenModal] = useState(false);
  const [openRepertoireModal, setOpenRepertoireModal] = useState(false);
  const [, setTabs] = useAtom(tabsAtom);
  const setActiveTab = useSetAtom(activeTabAtom);

  const [recentFiles, setRecentFiles] = useAtom(recentFilesAtom);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    const checkFiles = async () => {
      const newRecentFiles = await Promise.all(
        recentFiles.map(async (file) => {
          const exists = await commands.fileExists(file.path);
          if (exists.status === "ok" && !exists.data) {
            return null;
          }
          return file;
        }),
      );
      const filtered = newRecentFiles.filter((f) => f !== null);
      if (!cancelled && filtered.length !== recentFiles.length) {
        setRecentFiles(filtered);
      }
    };
    checkFiles();
    return () => {
      cancelled = true;
    };
  }, [recentFiles, setRecentFiles]);

  const openRecentFile = useCallback(
    async (file: RecentFile) => {
      await openFile(file, setTabs, setActiveTab);
      navigate({ to: "/" });
    },
    [setTabs, setActiveTab, navigate],
  );

  const updateTab = (name: string, type: Tab["type"]) => {
    setTabs((prev: Tab[]) =>
      prev.some((tab) => tab.value === id)
        ? prev.map((tab) => (tab.value === id ? { ...tab, name, type } : tab))
        : prev,
    );
  };

  const openFileDialog = useOpenFileDialog();
  const keyMap = useAtomValue(keyMapAtom);

  const actions = [
    {
      icon: IconChessKnight,
      title: t("Home.Card.PlayChess.Title"),
      description: t("Home.Card.PlayChess.Desc"),
      onClick: () => updateTab(t("Home.NewGame"), "play"),
    },
    {
      icon: ChessboardIcon,
      title: t("Home.Card.AnalysisBoard.Title"),
      description: t("Home.Card.AnalysisBoard.Desc"),
      onClick: () => updateTab(t("Home.Card.AnalysisBoard.Title"), "analysis"),
    },
    {
      icon: IconPuzzle,
      title: t("Home.Card.Puzzle.Title"),
      description: t("Home.Card.Puzzle.Desc"),
      onClick: () => updateTab(t("Home.PuzzleTraining"), "puzzles"),
    },
    {
      icon: IconTargetArrow,
      title: t("Home.Card.NewRepertoire.Title"),
      description: t("Home.Card.NewRepertoire.Desc"),
      onClick: () => {
        setOpenRepertoireModal(true);
      },
    },
    {
      icon: IconFileImport,
      startsGroup: true,
      title: t("Home.Card.ImportGame.Title"),
      description: t("Home.Card.ImportGame.Desc"),
      onClick: () => {
        setOpenModal(true);
      },
    },
    {
      icon: IconFolder,
      title: t("Home.OpenPgnFile"),
      shortcut: keyMap.OPEN_FILE.keys.replace(/(^|\+)\w/g, (key) => key.toUpperCase()),
      onClick: openFileDialog,
    },
  ];

  return (
    <>
      <ImportModal
        openModal={openModal}
        setOpenModal={setOpenModal}
        setTabs={setTabs}
        setActiveTab={setActiveTab}
      />
      <CreateRepertoireModal opened={openRepertoireModal} setOpened={setOpenRepertoireModal} />
      <div className={classes.home}>
        <div className={classes.columns}>
          <section>
            <header className={classes.heading}>
              <h2>{t("Home.Start")}</h2>
            </header>
            {actions.map(({ icon: Icon, title, description, shortcut, startsGroup, onClick }) => (
              <UnstyledButton
                key={title}
                className={classes.action}
                data-starts-group={startsGroup}
                title={description}
                onClick={onClick}
              >
                <Icon size="1.25rem" stroke={1.75} aria-hidden />
                {title}
                {shortcut && <kbd className={classes.shortcut}>{shortcut}</kbd>}
              </UnstyledButton>
            ))}
          </section>
          <section>
            <header className={classes.heading}>
              <h2>{t("Home.RecentFiles.Title")}</h2>
              <UnstyledButton
                className={classes.filesButton}
                onClick={() => navigate({ to: "/files" })}
              >
                <IconFolder size="1.125rem" stroke={1.75} aria-hidden />
                {t("Home.RecentFiles.BrowseFiles")}
              </UnstyledButton>
            </header>
            {recentFiles.length === 0 ? (
              <div className={classes.empty}>
                <IconFolderOpen size="2rem" stroke={1.75} aria-hidden />
                <strong>{t("Home.RecentFiles.NoRecentFiles")}</strong>
                <span>{t("Home.RecentFiles.EmptyDescription")}</span>
                <UnstyledButton className={classes.filesButton} onClick={openFileDialog}>
                  {t("Home.OpenPgnFile")}
                </UnstyledButton>
              </div>
            ) : (
              recentFiles.map((file) => (
                <RecentFileRow
                  key={file.path}
                  file={file}
                  onOpen={openRecentFile}
                  duplicateName={recentFiles.some(
                    (other) => other.path !== file.path && recentName(other) === recentName(file),
                  )}
                />
              ))
            )}
          </section>
        </div>
      </div>
    </>
  );
}
