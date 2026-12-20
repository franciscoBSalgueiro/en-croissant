import {
  ActionIcon,
  Autocomplete,
  createTheme,
  Input,
  localStorageColorSchemeManager,
  MantineProvider,
  Textarea,
  TextInput,
  v8CssVariablesResolver,
} from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { getVersion } from "@tauri-apps/api/app";
import { convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getMatches } from "@tauri-apps/plugin-cli";
import { getCurrent, onOpenUrl } from "@tauri-apps/plugin-deep-link";
import { ask } from "@tauri-apps/plugin-dialog";
import { attachConsole, error, info, warn } from "@tauri-apps/plugin-log";
import { relaunch } from "@tauri-apps/plugin-process";
import { check } from "@tauri-apps/plugin-updater";
import { getDefaultStore, useAtom, useAtomValue, useSetAtom } from "jotai";
import { ContextMenuProvider } from "mantine-contextmenu";
import posthog from "posthog-js";
import { useEffect, useRef } from "react";
import { DndProvider } from "react-dnd";
import { HTML5Backend } from "react-dnd-html5-backend";
import ErrorComponent from "@/components/ErrorComponent";
import { getDatabasesDir, getDocumentDir, getEnginesDir, getPuzzlesDir } from "@/utils/directories";
import { initUserAgent } from "@/utils/http";
import { commands } from "./bindings";
import { routeTree } from "./routeTree.gen";
import {
  activeTabAtom,
  customAssetsLoadedAtom,
  customBoardsAtom,
  customPieceSetsAtom,
  databaseConversionStateAtom,
  fontSizeAtom,
  is3dAtom,
  pieceSetAtom,
  primaryColorAtom,
  spellCheckAtom,
  storedDatabasesDirAtom,
  storedDocumentDirAtom,
  storedEnginesDirAtom,
  storedPuzzlesDirAtom,
  tabsAtom,
  telemetryEnabledAtom,
} from "./state/atoms";
import { handleDeepLink, openCommandLineFile } from "./utils/launch";

import "@/styles/chessgroundBaseOverride.css";
import "@/styles/chessgroundColorsOverride.css";

import "@mantine/charts/styles.css";
import "@mantine/core/styles.css";
import "@mantine/dates/styles.css";
import "@mantine/notifications/styles.css";
import "@mantine/tiptap/styles.css";

import "mantine-contextmenu/styles.css";
import "mantine-datatable/styles.css";

import "@/styles/global.css";

const colorSchemeManager = localStorageColorSchemeManager({
  key: "mantine-color-scheme",
});

export type Dirs = {
  documentDir: string;
  databasesDir: string;
  enginesDir: string;
  puzzlesDir: string;
};

const router = createRouter({
  routeTree,
  defaultErrorComponent: ErrorComponent,
  context: {
    loadDirs: async () => {
      const store = getDefaultStore();

      const documentDir = await getDocumentDir();
      const databasesDir = await getDatabasesDir();
      const enginesDir = await getEnginesDir();
      const puzzlesDir = await getPuzzlesDir();

      if (!store.get(storedDocumentDirAtom)) {
        store.set(storedDocumentDirAtom, documentDir);
      }

      if (!store.get(storedDatabasesDirAtom)) {
        store.set(storedDatabasesDirAtom, databasesDir);
      }

      if (!store.get(storedEnginesDirAtom)) {
        store.set(storedEnginesDirAtom, enginesDir);
      }

      if (!store.get(storedPuzzlesDirAtom)) {
        store.set(storedPuzzlesDirAtom, puzzlesDir);
      }

      return {
        documentDir,
        databasesDir,
        enginesDir,
        puzzlesDir,
      } as Dirs;
    },
  },
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const checkForUpdates = async () => {
  try {
    const update = await check();
    if (update) {
      const yes = await ask("Do you want to install the new version now?", {
        title: "New version available",
      });
      if (yes) {
        await update.downloadAndInstall();
        await relaunch();
      }
    }
  } catch (e) {
    error(`Failed to check for updates: ${e}`);
  }
};

const navigateToBoard = () => router.navigate({ to: "/" });

function useAppStartup() {
  const initialized = useRef(false);
  const [, setTabs] = useAtom(tabsAtom);
  const [, setActiveTab] = useAtom(activeTabAtom);
  const setCustomPieceSets = useSetAtom(customPieceSetsAtom);
  const setCustomBoards = useSetAtom(customBoardsAtom);
  const setCustomAssetsLoaded = useSetAtom(customAssetsLoadedAtom);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    const startupSequence = async () => {
      try {
        const result = await commands.getCustomAssets();
        if (result.status === "ok") {
          setCustomPieceSets(result.data.pieces);
          setCustomBoards(result.data.boards);
        } else {
          warn(`Failed to load custom assets: ${result.error}`);
        }
      } catch (e) {
        warn(`Failed to invoke get_custom_assets: ${e}`);
      } finally {
        setCustomAssetsLoaded(true);
      }

      await commands.closeSplashscreen();
      await initUserAgent();

      const detach = await attachConsole();
      info("React app started successfully");

      checkForUpdates();

      const store = getDefaultStore();
      const telemetryEnabled = store.get(telemetryEnabledAtom);

      posthog.init("phc_kgEBtifs0EgWlrl4ROYEbnsQ1b7BS2W5BKLNyXe7f8z", {
        api_host: "https://app.posthog.com",
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        disable_session_recording: true,
      });

      if (telemetryEnabled) {
        posthog.capture("app_started", { version: await getVersion() });
      }
      const unlistenFile = await listen<string>("open-cli-file", ({ payload }) => {
        void openCommandLineFile(payload, setTabs, setActiveTab, navigateToBoard);
      });

      try {
        const matches = await getMatches();
        if (matches.args.file.occurrences > 0) {
          info(`Opening file from command line: ${matches.args.file.value}`);
          if (typeof matches.args.file.value === "string") {
            const file = matches.args.file.value;
            await openCommandLineFile(file, setTabs, setActiveTab, navigateToBoard);
          }
        }
      } catch (e) {
        warn(`Failed to parse CLI args: ${e}`);
      }

      let unlistenDeepLink: (() => void) | undefined;
      try {
        const initialUrls = await getCurrent();
        if (initialUrls && initialUrls.length > 0) {
          for (const url of initialUrls) {
            void handleDeepLink(url, setTabs, setActiveTab, navigateToBoard);
          }
        }

        unlistenDeepLink = await onOpenUrl((urls) => {
          for (const url of urls) {
            void handleDeepLink(url, setTabs, setActiveTab, navigateToBoard);
          }
        });
      } catch (e) {
        warn(`Failed to setup deep links: ${e}`);
      }

      return () => {
        unlistenFile();
        if (detach) detach();
        if (unlistenDeepLink) unlistenDeepLink();
      };
    };

    let detachFn: (() => void) | undefined;
    startupSequence().then((fn) => {
      detachFn = fn;
    });

    return () => {
      if (detachFn) detachFn();
    };
  }, [setTabs, setActiveTab, setCustomPieceSets, setCustomBoards, setCustomAssetsLoaded]);
}

export default function App() {
  const primaryColor = useAtomValue(primaryColorAtom);
  const pieceSet = useAtomValue(pieceSetAtom);
  const fontSize = useAtomValue(fontSizeAtom);
  const spellCheck = useAtomValue(spellCheckAtom);
  const is3d = useAtomValue(is3dAtom);
  const setDatabaseConversionState = useSetAtom(databaseConversionStateAtom);
  const customPieceSets = useAtomValue(customPieceSetsAtom);

  useAppStartup();

  useEffect(() => {
    document.documentElement.style.fontSize = `${fontSize}%`;
  }, [fontSize]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;

    void listen<[number, number, string | null]>("convert_progress", (event) => {
      const [totalGames, elapsedMs, sourceFileName] = event.payload;
      setDatabaseConversionState((prev) => ({
        ...prev,
        inProgress: true,
        totalGames,
        elapsedSeconds: elapsedMs / 1000,
        sourceFileName: sourceFileName ?? prev.sourceFileName,
      }));
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      unlisten?.();
    };
  }, [setDatabaseConversionState]);

  const theme = createTheme({
    defaultRadius: "sm",
    primaryColor,
    colors: {
      dark: [
        "#C1C2C5",
        "#A6A7AB",
        "#909296",
        "#5c5f66",
        "#373A40",
        "#2C2E33",
        "#25262b",
        "#1A1B1E",
        "#141517",
        "#101113",
      ],
    },
    components: {
      ActionIcon: ActionIcon.extend({
        defaultProps: {
          variant: "transparent",
          color: "gray",
        },
      }),
      TextInput: TextInput.extend({ defaultProps: { spellCheck } }),
      Autocomplete: Autocomplete.extend({ defaultProps: { spellCheck } }),
      Textarea: Textarea.extend({ defaultProps: { spellCheck } }),
      Input: Input.extend({
        defaultProps: {
          // @ts-expect-error - Solve mantine input type check
          spellCheck,
        },
      }),
    },
  });

  const valid3dPieceSets = [
    "Basic",
    "CubesAndPi",
    "Experimental",
    "Glass",
    "Metal",
    "ModernJade",
    "ModernWood",
    "RedVBlue",
    "Staunton",
    "Trimmed",
    "Wood",
  ];

  const getPieceSet = (pieceSet: string, is3d: boolean) => {
    if (is3d && !valid3dPieceSets.includes(pieceSet)) {
      return "Staunton";
    }
    return pieceSet;
  };

  const activeCustomPieceSet = !is3d
    ? customPieceSets.find((s) => s.name === pieceSet)
    : undefined;

  const customPieceCss = activeCustomPieceSet
    ? Object.entries(activeCustomPieceSet.files)
        .filter((entry): entry is [string, string] => typeof entry[1] === "string")
        .map(
          ([selector, filePath]) =>
            `.${selector} { background-image: url("${convertFileSrc(filePath)}"); }`,
        )
        .join("\n")
    : null;

  return (
    <DndProvider backend={HTML5Backend}>
      {customPieceCss ? (
        <style id="custom-piece-set">{customPieceCss}</style>
      ) : (
        <link
          rel="stylesheet"
          href={`/pieces${is3d ? "-3d" : ""}/${getPieceSet(pieceSet, is3d)}.css`}
        />
      )}

      <MantineProvider
        cssVariablesResolver={v8CssVariablesResolver}
        colorSchemeManager={colorSchemeManager}
        defaultColorScheme="dark"
        theme={theme}
      >
        <ContextMenuProvider>
          <Notifications pauseResetOnHover="notification" />
          <RouterProvider router={router} />
        </ContextMenuProvider>
      </MantineProvider>
    </DndProvider>
  );
}