import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

type AsyncMock = (...args: unknown[]) => Promise<unknown>;

const mocks = vi.hoisted(() => ({
  createFile: vi.fn<AsyncMock>(),
  openFile: vi.fn<AsyncMock>(),
  writeTextFile: vi.fn<AsyncMock>(),
}));

vi.mock("@tanstack/react-router", () => ({
  useLoaderData: () => ({ documentDir: "/docs" }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@tauri-apps/api/path", () => ({
  resolve: async (...parts: string[]) => parts.join("/"),
  tempDir: async () => "/tmp",
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn<AsyncMock>() }));
vi.mock("@tauri-apps/plugin-fs", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  readTextFile: vi.fn<AsyncMock>(),
  writeTextFile: mocks.writeTextFile,
}));
vi.mock("@/bindings", () => ({ commands: {} }));
vi.mock("@/utils/files", () => ({
  createFile: mocks.createFile,
  openFile: mocks.openFile,
}));
vi.mock("../common/ImportImageButton", () => ({ default: () => null }));

import ImportModal from "./ImportModal";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no matchMedia or ResizeObserver, which Mantine reads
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

const PGN = '[Event "Test"]\n\n1. e4 e5 *';

let cleanup: (() => void) | undefined;
beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup?.());

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
}

function setValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = Object.getPrototypeOf(element);
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
}

async function renderModal() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MantineProvider>
        <ImportModal
          openModal={true}
          setOpenModal={() => {}}
          setTabs={() => {}}
          setActiveTab={() => {}}
        />
      </MantineProvider>,
    );
  });
  await flush();
  cleanup = () => {
    act(() => root.unmount());
    container.remove();
  };
}

async function pastePgnAndImport({ save }: { save: boolean }) {
  await renderModal();
  const textarea = document.body.querySelector("textarea");
  if (!textarea) throw new Error("PGN text area not found");
  await act(async () => setValue(textarea, PGN));

  if (save) {
    const checkbox = document.body.querySelector<HTMLInputElement>('input[type="checkbox"]');
    if (!checkbox) throw new Error("Save to Collection checkbox not found");
    await act(async () => checkbox.click());
    const nameInput = document.body.querySelector<HTMLInputElement>(
      'input[placeholder="Common.EnterFileName"]',
    );
    if (!nameInput) throw new Error("file name input not found");
    await act(async () => setValue(nameInput, "my-game"));
  }

  const importButton = [...document.body.querySelectorAll("button")].find(
    (button) => button.textContent === "Home.Card.ImportGame.Button",
  );
  if (!importButton) throw new Error("Import button not found");
  await act(async () => importButton.click());
  await flush();
}

test("pasted PGN with Save to Collection is saved to the collection", async () => {
  const fileInfo = {
    type: "file",
    name: "my-game",
    path: "/docs/my-game.pgn",
    numGames: 1,
    metadata: { type: "game", tags: [] },
    lastModified: 0,
  };
  mocks.createFile.mockResolvedValue({ isErr: false, isOk: true, value: fileInfo });

  await pastePgnAndImport({ save: true });

  expect(mocks.createFile).toHaveBeenCalledWith({
    filename: "my-game",
    filetype: "game",
    pgn: PGN,
    dir: "/docs",
  });
  expect(mocks.writeTextFile).not.toHaveBeenCalled();
  expect(mocks.openFile).toHaveBeenCalledWith(fileInfo, expect.any(Function), expect.any(Function));
});

test("pasted PGN with Save to Collection shows the error when the file exists", async () => {
  mocks.createFile.mockResolvedValue({
    isErr: true,
    isOk: false,
    error: new Error("File already exists"),
  });

  await pastePgnAndImport({ save: true });

  expect(mocks.openFile).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain("File already exists");
});

test("pasted PGN without Save to Collection still opens a temporary file", async () => {
  await pastePgnAndImport({ save: false });

  expect(mocks.createFile).not.toHaveBeenCalled();
  expect(mocks.writeTextFile).toHaveBeenCalledWith(
    expect.stringMatching(/^\/tmp\/import_\d+\.pgn$/),
    PGN,
  );
  expect(mocks.openFile).toHaveBeenCalledWith(
    expect.stringMatching(/^\/tmp\/import_\d+\.pgn$/),
    expect.any(Function),
    expect.any(Function),
  );
});
