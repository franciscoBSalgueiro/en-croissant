import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { createTreeStore } from "@/state/store/tree";
import AnnotationEditor from "./AnnotationEditor";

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

if (!document.fonts) {
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: {
      addEventListener: () => {},
      removeEventListener: () => {},
    },
  });
}

let cleanup: (() => void) | undefined;
afterEach(() => cleanup?.());

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
}

async function renderEditor() {
  const store = createTreeStore();
  store.getState().makeMoves({ payload: ["e4", "e5", "Nf3", "Nc6"] });
  store.getState().goToStart();

  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MantineProvider>
        <TreeStateContext.Provider value={store}>
          <AnnotationEditor />
        </TreeStateContext.Provider>
      </MantineProvider>,
    );
  });
  await flush();
  cleanup = () => {
    act(() => root.unmount());
    container.remove();
  };
  return { store, container };
}

function editorHasFocus(container: HTMLElement) {
  return container.querySelector(".ProseMirror")?.contains(document.activeElement) ?? false;
}

test("opening the annotation editor focuses it", async () => {
  const { container } = await renderEditor();
  expect(editorHasFocus(container)).toBe(true);
});

test("moving through the game does not take the focus back to the annotation editor", async () => {
  const { store, container } = await renderEditor();

  // The user leaves the editor, e.g. by clicking the board, then steps through the moves
  const outside = document.createElement("button");
  document.body.appendChild(outside);
  outside.focus();
  expect(editorHasFocus(container)).toBe(false);

  for (let i = 0; i < 3; i++) {
    await act(async () => store.getState().goToNext());
    await flush();
    expect(store.getState().position).toEqual(Array(i + 1).fill(0));
    expect(editorHasFocus(container)).toBe(false);
  }
  outside.remove();
});

test("Escape leaves the annotation editor so the move hotkeys work again", async () => {
  const { container } = await renderEditor();
  const editor = container.querySelector<HTMLElement>(".ProseMirror")!;
  expect(editorHasFocus(container)).toBe(true);

  await act(async () => {
    editor.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  expect(editorHasFocus(container)).toBe(false);
});

test("focuses the rich text editor when the window regains focus", async () => {
  const { container } = await renderEditor();

  const outside = document.createElement("button");
  document.body.appendChild(outside);
  outside.focus();
  expect(editorHasFocus(container)).toBe(false);

  await act(async () => {
    window.dispatchEvent(new Event("focus"));
  });
  await flush();

  expect(editorHasFocus(container)).toBe(true);
  outside.remove();
});

test("focuses the Markdown source textarea when the window regains focus", async () => {
  const { container } = await renderEditor();

  const toolbarButtons = container.querySelectorAll("button");
  const sourceToggle = toolbarButtons[toolbarButtons.length - 1];
  await act(async () => {
    sourceToggle.click();
  });
  await flush();

  const textarea = container.querySelector("textarea")!;
  expect(textarea).toBeTruthy();

  const outside = document.createElement("button");
  document.body.appendChild(outside);
  outside.focus();
  expect(document.activeElement).toBe(outside);

  await act(async () => {
    window.dispatchEvent(new Event("focus"));
  });

  expect(document.activeElement).toBe(textarea);
  outside.remove();
});
