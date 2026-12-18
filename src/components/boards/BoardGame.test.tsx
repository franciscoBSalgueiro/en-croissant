import { MantineProvider } from "@mantine/core";
import { createStore, Provider as JotaiProvider } from "jotai";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import {
  activeTabAtom,
  currentGameIdAtom,
  currentGameStateAtom,
  currentPlayersAtom,
  tabsAtom,
} from "@/state/atoms";
import { createTreeStore } from "@/state/store/tree";

type MockResult = { status: "ok"; data: null } | { status: "error"; error: string };

const { abortGameMock, getGameStateMock, gameOverListeners } = vi.hoisted(() => ({
  abortGameMock: vi.fn<(gameId: string) => Promise<MockResult>>(),
  getGameStateMock: vi.fn<(gameId: string) => Promise<MockResult>>(),
  gameOverListeners: new Set<
    (event: { payload: { gameId: string; moves: []; result: { type: string } } }) => void
  >(),
}));

vi.mock("@/bindings", () => ({
  commands: {
    abortGame: abortGameMock,
    getGameState: getGameStateMock,
    resignGame: () => Promise.resolve({ status: "ok", data: null }),
    startGame: () => Promise.resolve({ status: "ok", data: null }),
    makeGameMove: () => Promise.resolve({ status: "ok", data: null }),
    takeBackGameMove: () => Promise.resolve({ status: "ok", data: null }),
    getGameEngineLogs: () => Promise.resolve({ status: "ok", data: [] }),
  },
  events: {
    gameMoveEvent: { listen: () => Promise.resolve(() => {}) },
    clockUpdateEvent: { listen: () => Promise.resolve(() => {}) },
    gameOverEvent: {
      listen: (
        cb: (event: { payload: { gameId: string; moves: []; result: { type: string } } }) => void,
      ) => {
        gameOverListeners.add(cb);
        return Promise.resolve(() => {
          gameOverListeners.delete(cb);
        });
      },
    },
  },
}));

vi.mock("@tanstack/react-router", () => ({
  useLoaderData: () => ({ documentDir: "/tmp" }),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: () => Promise.resolve(null),
  save: () => Promise.resolve(null),
}));

vi.mock("@tauri-apps/plugin-fs", () => ({
  BaseDirectory: { AppData: 22 },
  readTextFile: () => Promise.reject(new Error("not mocked")),
  writeTextFile: () => Promise.resolve(),
  remove: () => Promise.resolve(),
  writeFile: () => Promise.resolve(),
}));

vi.mock("@tauri-apps/plugin-log", () => ({
  error: () => Promise.resolve(),
  warn: () => Promise.resolve(),
  info: () => Promise.resolve(),
}));

vi.mock("@tauri-apps/plugin-os", () => ({
  platform: () => "linux",
}));

vi.mock("dom-to-image-more", () => ({
  default: { toBlob: () => Promise.resolve(null) },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("./Board", () => ({
  default: () => <div data-testid="board" />,
}));

vi.mock("./EditingCard", () => ({
  default: () => <div data-testid="editing-card" />,
}));

vi.mock("./OpponentForm", () => ({
  DEFAULT_TIME_CONTROL: { seconds: 180000, increment: 2000 },
  OpponentForm: () => <div data-testid="opponent-form" />,
}));

vi.mock("../common/EngineLogsView", () => ({
  default: () => <div data-testid="engine-logs" />,
}));

vi.mock("../common/FileInput", () => ({
  default: () => <div data-testid="file-input" />,
}));

vi.mock("../common/GameInfo", () => ({
  default: () => <div data-testid="game-info" />,
}));

vi.mock("../common/GameNotation", () => ({
  default: ({ controls }: { controls?: React.ReactNode }) => (
    <div data-testid="game-notation">{controls}</div>
  ),
}));

vi.mock("../common/MoveControls", () => ({
  default: () => <div data-testid="move-controls" />,
}));

import BoardGame from "./BoardGame";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

window.matchMedia ??= (query: string) =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }) as MediaQueryList;

let cleanup: (() => void) | undefined;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  abortGameMock.mockReset();
  abortGameMock.mockResolvedValue({ status: "ok", data: null });
  getGameStateMock.mockReset();
  getGameStateMock.mockResolvedValue({ status: "error", error: "not mocked" });
  gameOverListeners.clear();
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
});

async function renderBoardGame(options?: {
  gameState?: "settingUp" | "playing" | "gameOver";
  gameId?: string | null;
  result?: "1-0" | "0-1" | "1/2-1/2" | "*";
}) {
  const portalIds = ["left", "topRight", "bottomRight"];
  const portals: HTMLElement[] = [];
  for (const id of portalIds) {
    const el = document.createElement("div");
    el.id = id;
    document.body.appendChild(el);
    portals.push(el);
  }

  const container = document.createElement("div");
  document.body.appendChild(container);

  const tabId = "tab-1";
  const jotaiStore = createStore();
  jotaiStore.set(tabsAtom, [
    { name: "Engine Match", value: tabId, type: "play", gameOrigin: { kind: "none" } },
  ]);
  jotaiStore.set(activeTabAtom, tabId);
  jotaiStore.set(currentGameStateAtom, options?.gameState ?? "playing");
  jotaiStore.set(
    currentGameIdAtom,
    options?.gameId !== undefined ? options.gameId : `${tabId}-game`,
  );
  jotaiStore.set(currentPlayersAtom, {
    white: { type: "engine", engine: null, go: { t: "Depth", c: 12 } },
    black: { type: "engine", engine: null, go: { t: "Depth", c: 12 } },
  });

  const treeStore = createTreeStore();
  if (options?.result) {
    treeStore.getState().setResult(options.result);
  }

  const root = createRoot(container);
  await act(async () => {
    root.render(
      <JotaiProvider store={jotaiStore}>
        <MantineProvider>
          <TreeStateContext.Provider value={treeStore}>
            <BoardGame />
          </TreeStateContext.Provider>
        </MantineProvider>
      </JotaiProvider>,
    );
  });

  cleanup = () => {
    act(() => root.unmount());
    container.remove();
    for (const el of portals) el.remove();
  };

  return { jotaiStore, treeStore };
}

function findButtonByText(text: string): HTMLButtonElement {
  const button = Array.from(document.querySelectorAll("button")).find(
    (b) => b.textContent?.trim() === text,
  );
  if (!button) throw new Error(`Button "${text}" not found`);
  return button;
}

test("Analyze button aborts a running engine-vs-engine game before switching to analysis mode", async () => {
  const { jotaiStore, treeStore } = await renderBoardGame({
    gameState: "playing",
    gameId: "tab-1-game",
  });

  const analyzeButton = findButtonByText("Analyze");
  await act(async () => {
    analyzeButton.click();
  });

  expect(abortGameMock).toHaveBeenCalledTimes(1);
  expect(abortGameMock).toHaveBeenCalledWith("tab-1-game");
  expect(jotaiStore.get(currentGameStateAtom)).toBe("gameOver");
  expect(jotaiStore.get(currentGameIdAtom)).toBeNull();
  expect(treeStore.getState().headers.result).toBe("*");
  expect(jotaiStore.get(tabsAtom)[0]?.type).toBe("analysis");
});

test("BoardControls Analyze action also aborts a running game before switching to analysis mode", async () => {
  const { jotaiStore } = await renderBoardGame({
    gameState: "playing",
    gameId: "tab-1-game",
  });

  const toolbarAnalyzeButton = document.querySelector<HTMLButtonElement>(
    'button[aria-label="Board.Action.AnalyzeGame"]',
  );
  expect(toolbarAnalyzeButton).not.toBeNull();

  await act(async () => {
    toolbarAnalyzeButton!.click();
  });

  expect(abortGameMock).toHaveBeenCalledTimes(1);
  expect(abortGameMock).toHaveBeenCalledWith("tab-1-game");
  expect(jotaiStore.get(currentGameStateAtom)).toBe("gameOver");
  expect(jotaiStore.get(currentGameIdAtom)).toBeNull();
  expect(jotaiStore.get(tabsAtom)[0]?.type).toBe("analysis");
});

test("rapid double-click on Analyze aborts only once and switches after abort resolves", async () => {
  let resolveAbort!: (val: { status: "ok"; data: null }) => void;
  abortGameMock.mockImplementation(
    () =>
      new Promise((resolve) => {
        resolveAbort = resolve;
      }),
  );

  const { jotaiStore } = await renderBoardGame({
    gameState: "playing",
    gameId: "tab-1-game",
  });

  const analyzeButton = findButtonByText("Analyze");
  await act(async () => {
    analyzeButton.click();
    analyzeButton.click();
  });

  expect(abortGameMock).toHaveBeenCalledTimes(1);
  expect(jotaiStore.get(tabsAtom)[0]?.type).toBe("play");

  await act(async () => {
    resolveAbort({ status: "ok", data: null });
  });

  expect(jotaiStore.get(tabsAtom)[0]?.type).toBe("analysis");
});

test("Analyze does not abort or overwrite the result when the game is already over", async () => {
  const { jotaiStore, treeStore } = await renderBoardGame({
    gameState: "gameOver",
    gameId: "tab-1-game",
    result: "1-0",
  });

  const analyzeButton = findButtonByText("Analyze");
  await act(async () => {
    analyzeButton.click();
  });

  expect(abortGameMock).not.toHaveBeenCalled();
  expect(treeStore.getState().headers.result).toBe("1-0");
  expect(jotaiStore.get(tabsAtom)[0]?.type).toBe("analysis");
});

test("preserves natural game-over result if gameOverEvent arrives while abortGame is pending", async () => {
  let resolveAbort!: (val: { status: "ok"; data: null }) => void;
  abortGameMock.mockImplementation(
    () =>
      new Promise((resolve) => {
        resolveAbort = resolve;
      }),
  );

  const { jotaiStore, treeStore } = await renderBoardGame({
    gameState: "playing",
    gameId: "tab-1-game",
  });

  const analyzeButton = findButtonByText("Analyze");
  await act(async () => {
    analyzeButton.click();
  });

  await act(async () => {
    for (const listener of gameOverListeners) {
      listener({
        payload: {
          gameId: "tab-1-game",
          moves: [],
          result: { type: "whiteWins" },
        },
      });
    }
    resolveAbort({ status: "ok", data: null });
  });

  expect(treeStore.getState().headers.result).toBe("1-0");
  expect(jotaiStore.get(tabsAtom)[0]?.type).toBe("analysis");
});
