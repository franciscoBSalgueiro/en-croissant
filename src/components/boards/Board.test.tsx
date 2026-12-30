import type { Config } from "@lichess-org/chessground/config";
import type { Key } from "@lichess-org/chessground/types";
import { MantineProvider } from "@mantine/core";
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { createTreeStore } from "@/state/store/tree";
import Board from "./Board";

let config: Config = {};
vi.mock("@/chessground/Chessground", () => ({
  Chessground: (props: Config) => {
    config = props;
    return null;
  },
}));
vi.mock("@tauri-apps/plugin-os", () => ({ platform: () => "linux" }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no matchMedia or ResizeObserver, which Mantine uses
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
window.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

let cleanup: (() => void) | undefined;
afterEach(() => cleanup?.());

test.each([
  ["a1", "8/8/8/8/8/8/8/R7"],
  ["e4", "8/8/8/8/4R3/8/8/8"],
  ["h8", "7R/8/8/8/8/8/8/8"],
])("places the selected piece on %s in the position editor", async (key, expected) => {
  const store = createTreeStore();
  store.getState().setFen("8/8/8/8/8/8/8/8 w - - 0 1");
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  cleanup = () => {
    act(() => root.unmount());
    container.remove();
  };
  await act(async () => {
    root.render(
      <MantineProvider>
        <TreeStateContext.Provider value={store}>
          <Board
            editingMode
            boardRef={createRef<HTMLDivElement>() as React.MutableRefObject<HTMLDivElement | null>}
            selectedPiece={{ role: "rook", color: "white" }}
          />
        </TreeStateContext.Provider>
      </MantineProvider>,
    );
  });

  act(() => config.events?.select?.(key as Key));

  expect(store.getState().currentNode().fen.split(" ")[0]).toBe(expected);
});
