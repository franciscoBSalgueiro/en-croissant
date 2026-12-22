import { MantineProvider } from "@mantine/core";
import { createStore, Provider } from "jotai";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { is3dAtom } from "@/state/atoms";
import { createTreeStore } from "@/state/store/tree";
import classes from "@/styles/Chessboard.module.css";
import PuzzleBoard from "./PuzzleBoard";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no matchMedia, which MantineProvider reads for the color scheme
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
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

let cleanup: (() => void) | undefined;
afterEach(() => cleanup?.());

test("the puzzle board drops the square 2D ratio while 3D pieces are on", async () => {
  const atoms = createStore();
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <Provider store={atoms}>
        <MantineProvider>
          <TreeStateContext.Provider value={createTreeStore()}>
            <PuzzleBoard
              puzzles={[]}
              currentPuzzle={0}
              changeCompletion={async () => {}}
              generatePuzzle={async () => {}}
              db={null}
            />
          </TreeStateContext.Provider>
        </MantineProvider>
      </Provider>,
    );
  });
  cleanup = () => {
    act(() => root.unmount());
    container.remove();
  };

  // Chessboard.module.css sets `aspect-ratio: 1`, except on `.chessboard.is3d`.
  const board = container.querySelector(`.${classes.chessboard}`)!;
  expect(board.classList.contains("is3d")).toBe(false);

  await act(async () => atoms.set(is3dAtom, true));
  expect(board.classList.contains("is3d")).toBe(true);

  await act(async () => atoms.set(is3dAtom, false));
  expect(board.classList.contains("is3d")).toBe(false);
});
