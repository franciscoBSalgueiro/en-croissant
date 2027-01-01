import { MantineProvider } from "@mantine/core";
import { getDefaultStore } from "jotai";
import { act, type ComponentProps, createRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Chessground } from "@/chessground/Chessground";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { buildFromTree } from "@/components/files/opening";
import {
  activeTabAtom,
  deckAtomFamily,
  practiceSessionStatsAtom,
  practiceStateAtom,
  tabsAtom,
} from "@/state/atoms";
import { createTreeStore } from "@/state/store/tree";
import Board from "./Board";

let board: ComponentProps<typeof Chessground>;
vi.mock("@/chessground/Chessground", () => ({
  Chessground: (props: ComponentProps<typeof Chessground>) => {
    board = props;
    return null;
  },
}));
vi.mock("@tauri-apps/plugin-os", () => ({ platform: () => "linux" }));
vi.mock("@/utils/sound", () => ({ playSound: () => {} }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no matchMedia or ResizeObserver, which Mantine uses
window.matchMedia ??= (media: string) =>
  ({
    matches: false,
    media,
    addEventListener() {},
    removeEventListener() {},
  }) as unknown as MediaQueryList;
window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const path = "/docs/repertoire.pgn";
const jotai = getDefaultStore();
const deckAtom = deckAtomFamily({ file: path, game: 0 });
let cleanup: (() => void) | undefined;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup?.();
  vi.useRealTimers();
});

/** Asks for 2. Nf3 after 1. e4 e5, as the practice panel does */
async function renderPractice(mode: "anki" | "full") {
  const tree = createTreeStore();
  tree.getState().makeMoves({ payload: ["e4", "e5", "Nf3", "Nc6"] });
  tree.getState().goToMove([0, 0]);
  tree.getState().setPracticePath([0, 0]);

  jotai.set(tabsAtom, [
    {
      name: "repertoire",
      value: "tab",
      type: "analysis",
      gameOrigin: {
        kind: "file",
        gameNumber: 0,
        file: {
          type: "file",
          name: "repertoire",
          path,
          numGames: 1,
          lastModified: 0,
          metadata: { type: "repertoire", tags: [] },
        },
      },
    },
  ]);
  jotai.set(activeTabAtom, "tab");
  jotai.set(deckAtom, { positions: buildFromTree(tree.getState().root, "white", []), logs: [] });
  jotai.set(practiceStateAtom, { phase: "waiting", currentFen: tree.getState().currentNode().fen });
  jotai.set(practiceSessionStatsAtom, {
    mode,
    remainingPositions: [0],
    correct: 0,
    incorrect: 0,
    streak: 0,
    bestStreak: 0,
  });

  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      <MantineProvider>
        <TreeStateContext.Provider value={tree}>
          <Board practicing editingMode={false} boardRef={createRef<HTMLDivElement>() as any} />
        </TreeStateContext.Provider>
      </MantineProvider>,
    ),
  );
  cleanup = () => act(() => root.unmount());
  return tree;
}

/** Plays a move as the user would: chessground ignores moves when no color can move */
async function play(from: string, to: string) {
  if (!board.movable?.color) return;
  await act(async () => board.movable?.events?.after?.(from as any, to as any, {} as any));
}

test.each(["anki", "full"] as const)(
  "a wrong move in %s practice is counted once",
  async (mode) => {
    const tree = await renderPractice(mode);

    await play("a2", "a3");
    await play("h2", "h3");
    await act(async () => vi.advanceTimersByTimeAsync(500));
    await play("a2", "a3");
    await play("g1", "f3");

    expect(jotai.get(practiceStateAtom).phase).toBe("incorrect");
    expect(jotai.get(practiceSessionStatsAtom).incorrect).toBe(1);
    expect(jotai.get(deckAtom).logs.map((log) => log.rating)).toEqual(mode === "anki" ? [1] : []);

    // Going back to the position must not allow another try either
    await act(async () => tree.getState().goToMove([0, 0]));
    await play("h2", "h3");
    expect(jotai.get(practiceSessionStatsAtom).incorrect).toBe(1);
  },
);

test("the correct move is shown on the board after a wrong one", async () => {
  const tree = await renderPractice("anki");

  await play("a2", "a3");
  expect(tree.getState().position).toEqual([0, 0]);
  await act(async () => vi.advanceTimersByTimeAsync(500));

  expect(tree.getState().currentNode().san).toBe("Nf3");
});
