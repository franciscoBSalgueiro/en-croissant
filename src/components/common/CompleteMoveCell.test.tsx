// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { parseUci } from "chessops";
import { makeFen } from "chessops/fen";
import { makeSan } from "chessops/san";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { createTreeStore, type TreeStore } from "@/state/store/tree";
import { positionFromFen } from "@/utils/chessops";
import { createNode, defaultTree, type TreeNode } from "@/utils/treeReducer";
import CompleteMoveCell from "./CompleteMoveCell";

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
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

let cleanup: (() => void) | undefined;
afterEach(() => cleanup?.());

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function addMove(parent: TreeNode, uci: string, halfMoves: number) {
  const [pos] = positionFromFen(parent.fen);
  const move = parseUci(uci)!;
  const san = makeSan(pos!, move);
  pos!.play(move);
  const node = createNode({ fen: makeFen(pos!.toSetup()), move, san, halfMoves });
  parent.children.push(node);
  return node;
}

function makeStore() {
  const tree = defaultTree();
  const e4 = addMove(tree.root, "e2e4", 1);
  const e5 = addMove(e4, "e7e5", 2);
  const nf3 = addMove(e5, "g1f3", 3);
  addMove(nf3, "b8c6", 4);
  addMove(nf3, "d7d6", 4);
  return createTreeStore(undefined, tree);
}

async function renderMove(store: TreeStore, movePath: number[]) {
  const node = movePath.reduce((current, index) => current.children[index], store.getState().root);
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MantineProvider env="test">
        <TreeStateContext.Provider value={store}>
          <CompleteMoveCell
            movePath={movePath}
            halfMoves={node.halfMoves}
            move={node.san ?? ""}
            fen={node.fen}
            comment={node.comment}
            annotations={node.annotations}
            showComments={false}
            targetRef={{ current: null }}
          />
        </TreeStateContext.Provider>
      </MantineProvider>,
    );
  });
  await flush();
  cleanup = () => {
    act(() => root.unmount());
    container.remove();
  };
  return container.querySelector("button")!;
}

function makeNestedVariationStore() {
  const tree = defaultTree();
  const e4 = addMove(tree.root, "e2e4", 1);
  const e5 = addMove(e4, "e7e5", 2);
  const nf3 = addMove(e5, "g1f3", 3);
  addMove(nf3, "b8c6", 4);
  const d6 = addMove(nf3, "d7d6", 4);
  addMove(d6, "d2d4", 5);
  addMove(d6, "f1c4", 5);
  return createTreeStore(undefined, tree);
}

async function openMenuItems(cell: HTMLElement) {
  await act(async () => {
    cell.dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 }),
    );
  });
  await flush();
  const items = [...document.body.querySelectorAll<HTMLElement>("[data-menu-item]")];
  expect(items.length).toBeGreaterThan(0);
  return items;
}

async function openDeleteItem(cell: HTMLElement) {
  const items = await openMenuItems(cell);
  return items[items.length - 1];
}

test("Delete Move stays clickable after mousedown and deletes the move and its continuation", async () => {
  const store = makeStore();
  const cell = await renderMove(store, [0]);
  const deleteItem = await openDeleteItem(cell);

  await act(async () => {
    deleteItem.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  });
  await flush();
  expect(document.body.contains(deleteItem)).toBe(true);

  await act(async () => {
    deleteItem.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true }));
    deleteItem.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
  await flush();
  expect(store.getState().root.children).toHaveLength(0);
});

test("deleting a variation removes that branch only", async () => {
  const store = makeStore();
  const cell = await renderMove(store, [0, 0, 0, 1]);
  const deleteItem = await openDeleteItem(cell);

  await act(async () => {
    deleteItem.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    deleteItem.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true }));
    deleteItem.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
  await flush();

  const nf3 = store.getState().root.children[0].children[0].children[0];
  expect(nf3.children.map((child) => child.san)).toEqual(["Nc6"]);
});

test("Promote to Main Line promotes the selected nested variation to the main line", async () => {
  const store = makeNestedVariationStore();
  const cell = await renderMove(store, [0, 0, 0, 1, 1]);
  const items = await openMenuItems(cell);
  const promoteToMainLine = items[0];
  expect(promoteToMainLine.textContent).toMatch(/Promote to Main Line|Menu\.PromoteToMainLine/);

  await act(async () => {
    promoteToMainLine.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true }),
    );
    promoteToMainLine.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true }));
    promoteToMainLine.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
  await flush();

  const nf3 = store.getState().root.children[0].children[0].children[0];
  expect(nf3.children.map((child) => child.san)).toEqual(["d6", "Nc6"]);
  expect(nf3.children[0].children.map((child) => child.san)).toEqual(["Bc4", "d4"]);
  expect(store.getState().position).toEqual([0, 0, 0, 0, 0]);
});

test("clicking outside closes the menu", async () => {
  const store = makeStore();
  const cell = await renderMove(store, [0]);
  const deleteItem = await openDeleteItem(cell);

  await act(async () => {
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  });
  await flush();
  expect(document.body.contains(deleteItem)).toBe(false);
  expect(store.getState().root.children).toHaveLength(1);
});
