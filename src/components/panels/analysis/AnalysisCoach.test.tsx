import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test } from "vitest";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { createTreeStore } from "@/state/store/tree";
import { innerParsePGN } from "@/utils/chess";
import type { ExplanationEvidence } from "@/utils/explanation";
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

const evidence: ExplanationEvidence = {
  version: 1,
  grade: "blunder",
  best: "d4",
  loss: 150,
  accuracy: 42.5,
  before: { type: "cp", value: 20 },
  after: { type: "cp", value: -130 },
};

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
