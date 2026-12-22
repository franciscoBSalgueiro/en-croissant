import { MantineProvider } from "@mantine/core";
import { createStore, Provider } from "jotai";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { activeTabAtom, tabsAtom } from "@/state/atoms";
import { createTreeStore } from "@/state/store/tree";
import { defaultTree } from "@/utils/treeReducer";
import InfoPanel from "./InfoPanel";

// The keybinds ask Tauri for the platform while the module loads.
vi.mock("@tauri-apps/plugin-os", () => ({ platform: () => "linux" }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useLoaderData: () => ({ documentDir: "/" }),
  useNavigate: () => () => {},
}));
// Its autosizing textarea needs document.fonts, which jsdom does not have.
vi.mock("./PgnInput", () => ({ default: () => null }));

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

type Headers = Partial<ReturnType<typeof defaultTree>["headers"]>;

/** The board's Info tab for the second chapter of a repertoire file. */
async function renderInfoPanel(headers: Headers) {
  const store = createTreeStore();
  store.getState().setHeaders({ ...defaultTree().headers, ...headers });

  const atoms = createStore();
  const file = {
    type: "file" as const,
    name: "repertoire",
    path: "/repertoire.pgn",
    numGames: 3,
    metadata: { type: "repertoire" as const, tags: [] },
    lastModified: 0,
  };
  atoms.set(tabsAtom, [
    {
      name: "repertoire",
      value: "tab",
      type: "analysis",
      gameOrigin: { kind: "file", file, gameNumber: 1 },
    },
  ]);
  atoms.set(activeTabAtom, "tab");

  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const show = (visible: boolean) =>
    act(async () => {
      root.render(
        <Provider store={atoms}>
          <MantineProvider>
            <TreeStateContext.Provider value={store}>
              {visible && <InfoPanel />}
            </TreeStateContext.Provider>
          </MantineProvider>
        </Provider>,
      );
    });
  await show(true);
  cleanup = () => {
    act(() => root.unmount());
    container.remove();
  };
  return { container, show, store };
}

function chapterTitle(container: HTMLElement) {
  return container.querySelector("button[aria-expanded]")?.textContent;
}

async function typeTitle(container: HTMLElement, title: string) {
  const input = container.querySelector<HTMLInputElement>(
    'input[placeholder="Enter Opening Title"]',
  )!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, title);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

test("the chapter title survives leaving the Info tab", async () => {
  const { container, show } = await renderInfoPanel({ event: "" });
  await typeTitle(container, "Najdorf");
  expect(chapterTitle(container)).toBe("2. Najdorf");

  await show(false);
  await show(true);
  expect(chapterTitle(container)).toBe("2. Najdorf");
});

test("a saved chapter shows its title before the chapter list is opened", async () => {
  const { container } = await renderInfoPanel({ event: "Dragon" });
  expect(chapterTitle(container)).toBe("2. Dragon");
});

test("a game with players is titled like in the game list", async () => {
  const { container } = await renderInfoPanel({ white: "Tal", black: "Botvinnik", event: "WCh" });
  expect(chapterTitle(container)).toBe("2. Tal - Botvinnik");
});

test.each(["", "?"])("a chapter with the title %j is untitled", async (event) => {
  const { container } = await renderInfoPanel({ event });
  expect(chapterTitle(container)).toBe("2. Untitled");
});
