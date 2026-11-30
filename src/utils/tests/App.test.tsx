import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Provider, createStore } from "jotai";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import App, { type Dirs } from "@/App";
import { commands } from "@/bindings";
import {
  databaseConversionStateAtom,
  fontSizeAtom,
  is3dAtom,
  pieceSetAtom,
  storedDatabasesDirAtom,
  storedDocumentDirAtom,
  storedEnginesDirAtom,
  storedPuzzlesDirAtom,
  telemetryEnabledAtom,
} from "@/state/atoms";
import { getDatabasesDir, getDocumentDir, getEnginesDir, getPuzzlesDir } from "@/utils/directories";
import { initUserAgent } from "@/utils/http";
import { handleDeepLink, openCommandLineFile } from "@/utils/launch";
import { getVersion } from "@tauri-apps/api/app";
import type { EventCallback } from "@tauri-apps/api/event";
import { getCurrent, onOpenUrl } from "@tauri-apps/plugin-deep-link";
import { getMatches, type ArgMatch } from "@tauri-apps/plugin-cli";
import { attachConsole, error, info, warn } from "@tauri-apps/plugin-log";
import { ask } from "@tauri-apps/plugin-dialog";
import { relaunch } from "@tauri-apps/plugin-process";
import posthog from "posthog-js";

type Store = ReturnType<typeof createStore>;
type RouterConfig = { context: { loadDirs: () => Promise<Dirs> } };

const mockState = vi.hoisted(() => ({
  store: undefined as Store | undefined,
  navigate: vi.fn<(options: { to: string }) => Promise<void>>(),
  routerConfig: undefined as RouterConfig | undefined,
}));

const tauri = vi.hoisted(() => ({
  getMatches: vi.fn<typeof getMatches>(),
  listen: vi.fn<(event: string, handler: EventCallback<unknown>) => Promise<() => void>>(),
  attachConsole: vi.fn<() => Promise<() => void>>(),
  error: vi.fn<(message: string) => void>(),
  info: vi.fn<(message: string) => void>(),
  warn: vi.fn<(message: string) => void>(),
  getCurrent: vi.fn<() => Promise<string[] | null>>(),
  onOpenUrl: vi.fn<(handler: (urls: string[]) => void) => Promise<() => void>>(),
  getVersion: vi.fn<() => Promise<string>>(),
  ask: vi.fn<(message: string, options: unknown) => Promise<boolean>>(),
  relaunch: vi.fn<() => Promise<void>>(),
  check: vi.fn<() => Promise<{ downloadAndInstall: () => Promise<void> } | null>>(),
}));

const commandsMock = vi.hoisted(() => ({
  closeSplashscreen: vi.fn<() => Promise<void>>(),
}));

const dirMocks = vi.hoisted(() => ({
  getDatabasesDir: vi.fn<() => Promise<string>>(),
  getDocumentDir: vi.fn<() => Promise<string>>(),
  getEnginesDir: vi.fn<() => Promise<string>>(),
  getPuzzlesDir: vi.fn<() => Promise<string>>(),
  initUserAgent: vi.fn<() => Promise<void>>(),
}));

const launchMocks = vi.hoisted(() => ({
  openCommandLineFile: vi.fn<typeof openCommandLineFile>(),
  handleDeepLink: vi.fn<typeof handleDeepLink>(),
}));

const analytics = vi.hoisted(() => ({
  init: vi.fn<typeof posthog.init>(),
  capture: vi.fn<typeof posthog.capture>(),
}));

vi.mock("jotai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("jotai")>();
  return {
    ...actual,
    getDefaultStore: () => mockState.store,
  };
});

vi.mock("@/bindings", () => ({ commands: commandsMock }));
vi.mock("@/utils/directories", () => dirMocks);
vi.mock("@/utils/http", () => ({ initUserAgent: dirMocks.initUserAgent }));
vi.mock("@/utils/launch", () => launchMocks);
vi.mock("posthog-js", () => ({ default: analytics }));

vi.mock("@tauri-apps/plugin-cli", () => ({ getMatches: tauri.getMatches }));
vi.mock("@tauri-apps/api/event", () => ({ listen: tauri.listen }));
vi.mock("@tauri-apps/plugin-log", () => ({
  attachConsole: tauri.attachConsole,
  error: tauri.error,
  info: tauri.info,
  warn: tauri.warn,
}));
vi.mock("@tauri-apps/plugin-deep-link", () => ({
  getCurrent: tauri.getCurrent,
  onOpenUrl: tauri.onOpenUrl,
}));
vi.mock("@tauri-apps/api/app", () => ({ getVersion: tauri.getVersion }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ ask: tauri.ask }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch: tauri.relaunch }));
vi.mock("@tauri-apps/plugin-updater", () => ({ check: tauri.check }));

vi.mock("@tanstack/react-router", () => ({
  createRouter: (config: RouterConfig) => {
    mockState.routerConfig = config;
    return { navigate: mockState.navigate };
  },
  RouterProvider: () => null,
}));

vi.mock("@mantine/notifications", () => ({ Notifications: () => null }));
vi.mock("mantine-contextmenu", () => ({
  ContextMenuProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/ErrorComponent", () => ({ default: () => null }));
vi.mock("../../routeTree.gen", () => ({ routeTree: {} }));

let store: Store;
let root: Root | undefined;
let container: HTMLDivElement | null = null;
let fileHandler: EventCallback<unknown> | undefined;
let convertHandler: EventCallback<unknown> | undefined;
let liveDeepLinkHandler: ((urls: string[]) => void) | undefined;
let fileUnlisten: () => void;
let convertUnlisten: () => void;
let deepUnlisten: () => void;
let detachUnlisten: () => void;

function cliMatches(file: ArgMatch) {
  return { args: { file }, subcommand: null };
}

async function mountApp() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);

  await act(async () => {
    root!.render(
      <Provider store={store}>
        <App />
      </Provider>,
    );
  });

  return { container, unmount: unmountApp };
}

async function unmountApp() {
  if (root) {
    const current = root;
    root = undefined;
    await act(async () => {
      current.unmount();
    });
  }
  container?.remove();
  container = null;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", (media: string) =>
    Object.assign(new EventTarget(), { media, matches: false }),
  );
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.style.fontSize = "";
  document.documentElement.removeAttribute("data-mantine-color-scheme");

  store = createStore();
  mockState.store = store;
  store.set(telemetryEnabledAtom, false);
  store.set(pieceSetAtom, "staunty");
  fileHandler = undefined;
  convertHandler = undefined;
  liveDeepLinkHandler = undefined;
  fileUnlisten = vi.fn<() => void>();
  convertUnlisten = vi.fn<() => void>();
  deepUnlisten = vi.fn<() => void>();
  detachUnlisten = vi.fn<() => void>();

  vi.mocked(commands.closeSplashscreen).mockResolvedValue({ status: "ok", data: null });
  vi.mocked(initUserAgent).mockResolvedValue(undefined);
  vi.mocked(attachConsole).mockResolvedValue(detachUnlisten);
  tauri.check.mockResolvedValue(null);
  vi.mocked(ask).mockResolvedValue(false);
  vi.mocked(getVersion).mockResolvedValue("1.2.3");
  vi.mocked(relaunch).mockResolvedValue(undefined);
  vi.mocked(getMatches).mockResolvedValue(cliMatches({ occurrences: 0, value: null }));
  vi.mocked(getCurrent).mockResolvedValue([]);
  vi.mocked(onOpenUrl).mockImplementation((handler) => {
    liveDeepLinkHandler = handler;
    return Promise.resolve(deepUnlisten);
  });
  vi.mocked(getDocumentDir).mockResolvedValue("/docs/EnCroissant");
  vi.mocked(getDatabasesDir).mockResolvedValue("/data/db");
  vi.mocked(getEnginesDir).mockResolvedValue("/data/engines");
  vi.mocked(getPuzzlesDir).mockResolvedValue("/data/puzzles");
  vi.mocked(openCommandLineFile).mockResolvedValue(undefined);
  vi.mocked(handleDeepLink).mockResolvedValue(undefined);
  mockState.navigate.mockResolvedValue(undefined);

  tauri.listen.mockImplementation((event, handler) => {
    if (event === "open-cli-file") {
      fileHandler = handler;
      return Promise.resolve(fileUnlisten);
    }
    if (event === "convert_progress") {
      convertHandler = handler;
      return Promise.resolve(convertUnlisten);
    }
    return Promise.resolve(() => {});
  });
});

afterEach(async () => {
  await unmountApp();
  vi.unstubAllGlobals();
  document.documentElement.style.fontSize = "";
  document.documentElement.removeAttribute("data-mantine-color-scheme");
  localStorage.clear();
  sessionStorage.clear();
});

test("should hand a CLI string file to launch and navigate to the board", async () => {
  vi.mocked(getMatches).mockResolvedValue(cliMatches({ occurrences: 1, value: "/tmp/game.pgn" }));

  await mountApp();

  expect(openCommandLineFile).toHaveBeenCalledTimes(1);
  const args = vi.mocked(openCommandLineFile).mock.calls[0];
  expect(args[0]).toBe("/tmp/game.pgn");
  expect(typeof args[1]).toBe("function");
  expect(typeof args[2]).toBe("function");
  expect(typeof args[3]).toBe("function");

  await args[3]();
  expect(mockState.navigate).toHaveBeenCalledWith({ to: "/" });
  expect(info).toHaveBeenCalledWith(expect.stringContaining("/tmp/game.pgn"));
});

test.each<ArgMatch>([
  { occurrences: 0, value: null },
  { occurrences: 1, value: true },
  { occurrences: 2, value: ["/tmp/first.pgn", "/tmp/second.pgn"] },
])("should ignore a CLI file match with value $value", async (file) => {
  vi.mocked(getMatches).mockResolvedValue(cliMatches(file));
  await mountApp();
  expect(openCommandLineFile).not.toHaveBeenCalled();
});

test("should forward live file events to launch and navigate", async () => {
  await mountApp();
  expect(fileHandler).toBeDefined();

  await act(async () => {
    fileHandler!({ event: "open-cli-file", id: 7, payload: "/tmp/live.pgn" });
  });

  expect(openCommandLineFile).toHaveBeenCalledTimes(1);
  const args = vi.mocked(openCommandLineFile).mock.calls[0];
  expect(args[0]).toBe("/tmp/live.pgn");
  await args[3]();
  expect(mockState.navigate).toHaveBeenCalledWith({ to: "/" });
});

test("should forward each initial and live deep link in order", async () => {
  const initial = ["encroissant://import?url=first", "encroissant://import?url=second"];
  const live = ["encroissant://import?url=third", "encroissant://import?url=fourth"];
  vi.mocked(getCurrent).mockResolvedValue(initial);

  await mountApp();
  expect(vi.mocked(handleDeepLink).mock.calls.map(([url]) => url)).toEqual(initial);
  await act(async () => {
    liveDeepLinkHandler!(live);
  });

  expect(vi.mocked(handleDeepLink).mock.calls.map(([url]) => url)).toEqual([...initial, ...live]);
});

test("should release registered startup and conversion listeners on unmount", async () => {
  const mounted = await mountApp();
  await mounted.unmount();

  expect(fileUnlisten).toHaveBeenCalledExactlyOnceWith();
  expect(convertUnlisten).toHaveBeenCalledExactlyOnceWith();
  expect(deepUnlisten).toHaveBeenCalledExactlyOnceWith();
  expect(detachUnlisten).toHaveBeenCalledExactlyOnceWith();
});

test("should warn when CLI parsing fails and continue registering deep links", async () => {
  vi.mocked(getMatches).mockRejectedValue(new Error("cli boom"));

  await mountApp();

  expect(warn).toHaveBeenCalledWith("Failed to parse CLI args: Error: cli boom");
  expect(onOpenUrl).toHaveBeenCalledOnce();
});

test("should warn when opening the initial deep links fails", async () => {
  vi.mocked(getCurrent).mockRejectedValue(new Error("deep boom"));
  await mountApp();
  expect(warn).toHaveBeenCalledWith("Failed to setup deep links: Error: deep boom");
});

test("should warn when registering the live deep-link listener fails", async () => {
  vi.mocked(onOpenUrl).mockRejectedValue(new Error("listener boom"));
  await mountApp();
  expect(warn).toHaveBeenCalledWith("Failed to setup deep links: Error: listener boom");
});

test("should skip updates when none are available", async () => {
  tauri.check.mockResolvedValue(null);

  await mountApp();

  expect(ask).not.toHaveBeenCalled();
  expect(relaunch).not.toHaveBeenCalled();
});

test("should not install a declined update", async () => {
  const downloadAndInstall = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  tauri.check.mockResolvedValue({ downloadAndInstall });
  vi.mocked(ask).mockResolvedValue(false);

  await mountApp();

  expect(ask).toHaveBeenCalledWith(expect.stringContaining("install"), {
    title: "New version available",
  });
  expect(downloadAndInstall).not.toHaveBeenCalled();
  expect(relaunch).not.toHaveBeenCalled();
});

test("should wait for an accepted update to install before relaunching", async () => {
  const installation = Promise.withResolvers<void>();
  const downloadAndInstall = vi.fn<() => Promise<void>>().mockReturnValue(installation.promise);
  tauri.check.mockResolvedValue({ downloadAndInstall });
  vi.mocked(ask).mockResolvedValue(true);

  await mountApp();
  expect(downloadAndInstall).toHaveBeenCalledOnce();
  expect(relaunch).not.toHaveBeenCalled();

  await act(async () => {
    installation.resolve();
  });
  expect(relaunch).toHaveBeenCalledOnce();
});

test("should log updater failures", async () => {
  tauri.check.mockRejectedValue(new Error("updater down"));

  await mountApp();

  expect(error).toHaveBeenCalledWith("Failed to check for updates: Error: updater down");
});

test("should keep telemetry disabled without capturing an app start", async () => {
  store.set(telemetryEnabledAtom, false);

  await mountApp();

  expect(posthog.init).toHaveBeenCalledWith(
    expect.any(String),
    expect.objectContaining({
      autocapture: false,
      capture_pageview: false,
      disable_session_recording: true,
    }),
  );
  expect(posthog.capture).not.toHaveBeenCalled();
  expect(getVersion).not.toHaveBeenCalled();
});

test("should capture app start when telemetry is enabled", async () => {
  store.set(telemetryEnabledAtom, true);
  vi.mocked(getVersion).mockResolvedValue("9.9.9");

  await mountApp();

  expect(posthog.capture).toHaveBeenCalledWith("app_started", { version: "9.9.9" });
});

test("should fill default directories through the router loader", async () => {
  const dirs = await mockState.routerConfig!.context.loadDirs();

  expect(dirs).toEqual({
    documentDir: "/docs/EnCroissant",
    databasesDir: "/data/db",
    enginesDir: "/data/engines",
    puzzlesDir: "/data/puzzles",
  });
  expect(store.get(storedDocumentDirAtom)).toBe("/docs/EnCroissant");
  expect(store.get(storedDatabasesDirAtom)).toBe("/data/db");
  expect(store.get(storedEnginesDirAtom)).toBe("/data/engines");
  expect(store.get(storedPuzzlesDirAtom)).toBe("/data/puzzles");
});

test("should preserve already-selected directories through the router loader", async () => {
  store.set(storedDocumentDirAtom, "/chosen/docs");
  store.set(storedDatabasesDirAtom, "/chosen/db");
  store.set(storedEnginesDirAtom, "/chosen/engines");
  store.set(storedPuzzlesDirAtom, "/chosen/puzzles");

  const dirs = await mockState.routerConfig!.context.loadDirs();

  expect(dirs).toEqual({
    documentDir: "/docs/EnCroissant",
    databasesDir: "/data/db",
    enginesDir: "/data/engines",
    puzzlesDir: "/data/puzzles",
  });
  expect(store.get(storedDocumentDirAtom)).toBe("/chosen/docs");
  expect(store.get(storedDatabasesDirAtom)).toBe("/chosen/db");
  expect(store.get(storedEnginesDirAtom)).toBe("/chosen/engines");
  expect(store.get(storedPuzzlesDirAtom)).toBe("/chosen/puzzles");
});

test("should track database conversion progress and preserve a source filename", async () => {
  await mountApp();
  expect(convertHandler).toBeDefined();

  await act(async () => {
    convertHandler!({
      event: "convert_progress",
      id: 1,
      payload: [1200, 5750, "games.pgn"],
    });
  });

  expect(store.get(databaseConversionStateAtom)).toEqual({
    inProgress: true,
    totalGames: 1200,
    elapsedSeconds: 5.75,
    targetDatabasePath: null,
    targetDatabaseTitle: null,
    sourceFileName: "games.pgn",
  });

  await act(async () => {
    convertHandler!({
      event: "convert_progress",
      id: 2,
      payload: [1200, 10000, null],
    });
  });

  const state = store.get(databaseConversionStateAtom);
  expect(state.elapsedSeconds).toBe(10);
  expect(state.sourceFileName).toBe("games.pgn");
});

test("should update the document font size when the preference changes", async () => {
  store.set(fontSizeAtom, 90);
  await mountApp();
  expect(document.documentElement.style.fontSize).toBe("90%");

  await act(async () => {
    store.set(fontSizeAtom, 125);
  });
  expect(document.documentElement.style.fontSize).toBe("125%");
});

test.each([
  { pieceSet: "staunty", is3d: false, href: "/pieces/staunty.css" },
  { pieceSet: "Wood", is3d: true, href: "/pieces-3d/Wood.css" },
  { pieceSet: "staunty", is3d: true, href: "/pieces-3d/Staunton.css" },
])(
  "should load $href for piece set $pieceSet in 3D mode $is3d",
  async ({ pieceSet, is3d, href }) => {
    store.set(pieceSetAtom, pieceSet);
    store.set(is3dAtom, is3d);
    const { container } = await mountApp();
    expect(container.querySelector('link[rel="stylesheet"]')?.getAttribute("href")).toBe(href);
  },
);

test.fails("should unlisten conversion progress when registration finishes after unmount", async () => {
  const gate = Promise.withResolvers<() => void>();
  tauri.listen.mockImplementation((event, handler) => {
    if (event === "convert_progress") {
      convertHandler = handler;
      return gate.promise;
    }
    fileHandler = handler;
    return Promise.resolve(fileUnlisten);
  });

  const mounted = await mountApp();
  expect(convertHandler).toBeDefined();

  await mounted.unmount();
  await act(async () => {
    gate.resolve(convertUnlisten);
  });

  expect(convertUnlisten).toHaveBeenCalledTimes(1);
});

test.fails("should dispose completed startup listeners when unmount beats deep-link registration", async () => {
  const gate = Promise.withResolvers<() => void>();
  vi.mocked(onOpenUrl).mockImplementation((handler) => {
    liveDeepLinkHandler = handler;
    return gate.promise;
  });

  const mounted = await mountApp();
  expect(fileHandler).toBeDefined();
  expect(onOpenUrl).toHaveBeenCalledTimes(1);

  await mounted.unmount();
  await act(async () => {
    gate.resolve(deepUnlisten);
  });

  expect(
    [fileUnlisten, deepUnlisten, detachUnlisten].map(
      (dispose) => vi.mocked(dispose).mock.calls.length,
    ),
  ).toEqual([1, 1, 1]);
});
