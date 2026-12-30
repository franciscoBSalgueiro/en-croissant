import { MantineProvider } from "@mantine/core";
import { getDefaultStore } from "jotai";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { buildFromTree, updateCardPerformance } from "@/components/files/opening";
import { activeTabAtom, type PracticeData, tabsAtom } from "@/state/atoms";
import { createTreeStore } from "@/state/store/tree";
import PracticePanel from "./PracticePanel";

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

test("keeps the saved progress of a game whose deck was not loaded yet", async () => {
  const path = "/docs/study.pgn";
  const gameNumber = 1;
  const tree = createTreeStore();
  tree.getState().makeMoves({ payload: ["e4", "e5", "Nf3", "Nc6"] });

  let deck: PracticeData = {
    positions: buildFromTree(tree.getState().root, "white", []),
    logs: [],
  };
  updateCardPerformance(
    (update) => {
      deck = typeof update === "function" ? update(deck) : update;
    },
    0,
    deck.positions[0].card,
    3,
  );
  const key = `deck-${path}-${gameNumber}`;
  const saved = JSON.stringify(deck);
  localStorage.setItem(key, saved);

  const store = getDefaultStore();
  store.set(tabsAtom, [
    {
      name: "study",
      value: "tab",
      type: "analysis",
      gameOrigin: {
        kind: "file",
        gameNumber,
        file: {
          type: "file",
          name: "study",
          path,
          numGames: 2,
          lastModified: 0,
          metadata: { type: "repertoire", tags: [] },
        },
      },
    },
  ]);
  store.set(activeTabAtom, "tab");

  const root = createRoot(document.createElement("div"));
  await act(async () =>
    root.render(
      <MantineProvider>
        <TreeStateContext.Provider value={tree}>
          <PracticePanel />
        </TreeStateContext.Provider>
      </MantineProvider>,
    ),
  );
  await act(async () => root.unmount());

  expect(JSON.parse(localStorage.getItem(key)!)).toEqual(JSON.parse(saved));
});
