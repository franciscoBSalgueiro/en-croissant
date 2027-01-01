import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { createTreeStore } from "@/state/store/tree";
import { innerParsePGN } from "@/utils/chess";
import { MISTAKE_TRAINING_MOVE_EVENT } from "@/utils/training";
import AnalysisCoach from "./AnalysisCoach";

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

test("renders the three analysis toggles, explanation, and threat status", async () => {
  const tree = innerParsePGN([
    { type: "San", value: "e4" },
    {
      type: "Comment",
      value:
        "[%ec_v 1] [%ec_grade blunder] [%ec_best d4] [%ec_loss 150] [%ec_acc 42.5] [%ec_before cp:20] [%ec_after cp:-130]",
    },
  ]);
  tree.position = [0];
  const store = createTreeStore(undefined, tree);
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MantineProvider>
        <TreeStateContext.Provider value={store}>
          <AnalysisCoach />
        </TreeStateContext.Provider>
      </MantineProvider>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

  expect(container.textContent).toContain("Show explanations");
  expect(container.textContent).toContain("Visual explanations");
  expect(container.textContent).toContain("Threat alerts");
  expect(container.textContent).toContain("Blunder");
  expect(container.textContent).toContain("e4 is classified as a blunder.");
  expect(container.textContent).toContain("No immediate mate or material threats detected.");

  const checkboxes = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
  expect(checkboxes).toHaveLength(3);
  await act(async () => {
    checkboxes[0].click();
  });
  expect(container.textContent).not.toContain("e4 is classified as a blunder.");
  expect(container.textContent).toContain("Show explanations");
  expect(container.textContent).toContain("Threat alerts");

  await act(async () => root.unmount());
  container.remove();
});

test("board moves are scored automatically without adding them to the game tree", async () => {
  const tree = innerParsePGN([
    { type: "San", value: "e4" },
    {
      type: "Comment",
      value:
        "[%ec_v 1] [%ec_grade mistake] [%ec_best d4] [%ec_loss 160] [%ec_before cp:20] [%ec_after cp:-140]",
    },
  ]);
  tree.position = [];
  const store = createTreeStore(undefined, tree);
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MantineProvider>
        <TreeStateContext.Provider value={store}>
          <AnalysisCoach />
        </TreeStateContext.Provider>
      </MantineProvider>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  const button = (text: string) =>
    Array.from(container.querySelectorAll("button")).find((item) =>
      item.textContent?.includes(text),
    )!;
  await act(async () => button("Train White mistakes (1)").click());
  const childrenBefore = store.getState().root.children.length;

  await act(async () => {
    window.dispatchEvent(
      new CustomEvent(MISTAKE_TRAINING_MOVE_EVENT, {
        detail: { uci: "g1f3", san: "Nf3" },
      }),
    );
  });
  expect(store.getState().position).toEqual([0]);
  expect(store.getState().root.children[0].children).toHaveLength(0);
  expect(store.getState().root.children.length).toBe(childrenBefore);
  expect(container.textContent).toContain("Not quite. You tried Nf3.");
  expect(container.textContent).toContain("Best move: d4");
  expect(container.textContent).toContain("Correct: 0 / 1");

  await act(async () => button("Finish").click());
  await act(async () => button("Train White mistakes (1)").click());
  await act(async () => {
    window.dispatchEvent(
      new CustomEvent(MISTAKE_TRAINING_MOVE_EVENT, {
        detail: { uci: "d2d4", san: "d4" },
      }),
    );
  });
  expect(container.textContent).toContain("Correct!");
  expect(container.textContent).toContain("Correct: 1 / 1");
  expect(container.textContent).toContain("Best move: d4");

  await act(async () => root.unmount());
  container.remove();
});

test("mistake training moves the board and reveals a stored answer", async () => {
  const tree = innerParsePGN([
    { type: "San", value: "e4" },
    {
      type: "Comment",
      value:
        "[%ec_v 1] [%ec_grade mistake] [%ec_best d4] [%ec_loss 160] [%ec_before cp:20] [%ec_after cp:-140]",
    },
  ]);
  tree.position = [];
  const store = createTreeStore(undefined, tree);
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MantineProvider>
        <TreeStateContext.Provider value={store}>
          <AnalysisCoach />
        </TreeStateContext.Provider>
      </MantineProvider>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

  const button = (text: string) =>
    Array.from(container.querySelectorAll("button")).find((item) =>
      item.textContent?.includes(text),
    )!;

  expect(button("Train White mistakes (1)")).toBeDefined();
  expect(button("Train Black mistakes (0)")).toBeDefined();
  await act(async () => button("Train White mistakes (1)").click());
  expect(store.getState().position).toEqual([]);
  expect(container.textContent).toContain("1. White to play. Find the better move.");
  expect(container.textContent).toContain("Mistake training · White");

  await act(async () => button("Show answer").click());
  expect(store.getState().position).toEqual([0]);
  expect(container.textContent).toContain("Answer revealed.");
  expect(container.textContent).toContain("Best move: d4");
  expect(container.textContent).toContain("Played: e4");
  expect(container.textContent).toContain("classified as a mistake");

  await act(async () => button("Finish").click());
  expect(button("Train White mistakes (1)")).toBeDefined();

  await act(async () => root.unmount());
  container.remove();
});
