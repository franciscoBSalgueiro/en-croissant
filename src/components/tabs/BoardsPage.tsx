import { DragDropContext, Draggable, Droppable } from "@hello-pangea/dnd";
import { ActionIcon, Box, ScrollArea, Tabs } from "@mantine/core";
import { useElementSize, useHotkeys } from "@mantine/hooks";
import { IconPlus } from "@tabler/icons-react";
import { useAtom, useAtomValue, useStore } from "jotai";
import { type ReactNode, startTransition, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Mosaic, type MosaicNode } from "react-mosaic-component";
import { match } from "ts-pattern";
import { commands } from "@/bindings";
import { activeTabAtom, isCompactLayoutAtom, showTabBarAtom, tabsAtom } from "@/state/atoms";
import { keyMapAtom } from "@/state/keybinds";
import { createDebouncedSessionStorage } from "@/state/store/debouncedStorage";
import { cancelReport, reportStore } from "@/state/store/reports";
import { createTreeStore, treeSnapshot } from "@/state/store/tree";
import { createTab, genID, isPersistentGameOrigin, type Tab } from "@/utils/tabs";
import type { TreeState } from "@/utils/treeReducer";
import { unwrap } from "@/utils/unwrap";
import BoardAnalysis, { AnalysisAutoSave } from "../boards/BoardAnalysis";
import BoardGame from "../boards/BoardGame";
import { TreeStateProvider } from "../common/TreeStateContext";
import Puzzles from "../puzzles/Puzzles";
import { BoardTab } from "./BoardTab";
import ConfirmChangesModal from "./ConfirmChangesModal";
import NewTabHome from "./NewTabHome";

import "react-mosaic-component/react-mosaic-component.css";

import "@/styles/react-mosaic.css";
import { platform } from "@tauri-apps/plugin-os";
import { atomWithStorage } from "jotai/utils";
import classes from "./BoardsPage.module.css";

const treeStorage = createDebouncedSessionStorage<TreeState>();

export default function BoardsPage() {
  const { t } = useTranslation();

  const [tabs, setTabs] = useAtom(tabsAtom);
  const [activeTab, setActiveTab] = useAtom(activeTabAtom);
  const atomStore = useStore();
  const [pendingClose, setPendingClose] = useState<string | null>(null);
  const pendingTab = tabs.find((tab) => tab.value === pendingClose);

  useEffect(() => {
    if (tabs.length === 0) {
      createTab({
        tab: { name: t("Tab.NewTab"), type: "new" },
        setTabs,
        setActiveTab,
      });
    } else if (!tabs.some((tab) => tab.value === activeTab)) {
      setActiveTab(tabs[0].value);
    }
  }, [tabs, activeTab, setActiveTab, setTabs, t]);

  const closeTab = useCallback(
    async (value: string | null, forced?: boolean) => {
      if (pendingClose && !forced) return;
      if (value !== null) {
        const tabs = atomStore.get(tabsAtom);
        const activeTab = atomStore.get(activeTabAtom);
        const closedTab = tabs.find((tab) => tab.value === value);
        if (!closedTab) return;
        if (!forced && closedTab.type === "analysis" && isPersistentGameOrigin(closedTab)) {
          if (treeStorage.getItem(value)?.state?.dirty) {
            setPendingClose(value);
            return;
          }
        }
        cancelReport(value);
        if (value === activeTab) {
          const index = tabs.findIndex((tab) => tab.value === value);
          if (tabs.length > 1) {
            if (index === tabs.length - 1) {
              startTransition(() => setActiveTab(tabs[index - 1].value));
            } else {
              startTransition(() => setActiveTab(tabs[index + 1].value));
            }
          } else {
            startTransition(() => setActiveTab(null));
          }
        }
        startTransition(() => setTabs((prev) => prev.filter((tab) => tab.value !== value)));
        unwrap(await commands.killEngines(value));
        await commands.abortGame(`${value}-game`);
      }
    },
    [atomStore, pendingClose, setTabs, setActiveTab],
  );

  function selectTab(index: number) {
    setActiveTab(tabs[Math.min(index, tabs.length - 1)].value);
  }

  function cycleTabs(reverse = false) {
    const index = tabs.findIndex((tab) => tab.value === activeTab);
    if (reverse) {
      if (index === 0) {
        setActiveTab(tabs[tabs.length - 1].value);
      } else {
        setActiveTab(tabs[index - 1].value);
      }
    } else {
      if (index === tabs.length - 1) {
        setActiveTab(tabs[0].value);
      } else {
        setActiveTab(tabs[index + 1].value);
      }
    }
  }

  const renameTab = useCallback(
    (value: string, name: string) => {
      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.value === value) {
            return { ...tab, name };
          }
          return tab;
        }),
      );
    },
    [setTabs],
  );

  const duplicateTab = useCallback(
    (value: string) => {
      const id = genID();
      const tab = tabs.find((tab) => tab.value === value);
      const activeReport = reportStore(value);
      const snapshot = activeReport?.getState() ?? treeStorage.getItem(value)?.state;
      if (snapshot) treeStorage.setItem(id, { version: 0, state: treeSnapshot(snapshot) });

      if (tab) {
        setTabs((prev) => [
          ...prev,
          {
            name: tab.name,
            value: id,
            type: tab.type,
            gameOrigin: activeReport ? { kind: "none" } : tab.gameOrigin,
          },
        ]);
        startTransition(() => setActiveTab(id));
      }
    },
    [tabs, setTabs, setActiveTab],
  );

  useEffect(() => {
    if (platform() !== "macos") return;

    const handler = (e: KeyboardEvent) => {
      if (e.metaKey && e.key.toLowerCase() === "w") {
        e.preventDefault();
        e.stopPropagation();
        closeTab(activeTab);
      }
    };

    window.addEventListener("keydown", handler, { capture: true });

    return () => window.removeEventListener("keydown", handler, { capture: true });
  }, [activeTab, closeTab]);

  const keyMap = useAtomValue(keyMapAtom);
  const showTabBar = useAtomValue(showTabBarAtom);

  const handleSetActiveTab = useCallback(
    (v: string) => {
      startTransition(() => setActiveTab(v));
    },
    [setActiveTab],
  );
  useHotkeys([
    [keyMap.CLOSE_TAB.keys, () => closeTab(activeTab)],
    [keyMap.CYCLE_TABS.keys, () => cycleTabs()],
    [keyMap.REVERSE_CYCLE_TABS.keys, () => cycleTabs(true)],
    ["alt+1", () => selectTab(0)],
    ["ctrl+1", () => selectTab(0)],
    ["alt+2", () => selectTab(1)],
    ["ctrl+2", () => selectTab(1)],
    ["alt+3", () => selectTab(2)],
    ["ctrl+3", () => selectTab(2)],
    ["alt+4", () => selectTab(3)],
    ["ctrl+4", () => selectTab(3)],
    ["alt+5", () => selectTab(4)],
    ["ctrl+5", () => selectTab(4)],
    ["alt+6", () => selectTab(5)],
    ["ctrl+6", () => selectTab(5)],
    ["alt+7", () => selectTab(6)],
    ["ctrl+7", () => selectTab(6)],
    ["alt+8", () => selectTab(7)],
    ["ctrl+8", () => selectTab(7)],
    ["alt+9", () => selectTab(tabs.length - 1)],
    ["ctrl+9", () => selectTab(tabs.length - 1)],
  ]);

  return (
    <Tabs
      value={activeTab}
      onChange={(v) => setActiveTab(v)}
      keepMounted={false}
      className={classes.tabsContainer}
    >
      {pendingTab && (
        <ConfirmChangesModal
          opened
          tab={pendingTab}
          getStore={() => {
            const live = reportStore(pendingTab.value);
            if (live) return live;
            const state = treeStorage.getItem(pendingTab.value)?.state;
            return state && createTreeStore(undefined, state);
          }}
          onClose={() => setPendingClose(null)}
          onConfirm={() => closeTab(pendingTab.value, true)}
        />
      )}
      {showTabBar && (
        <ScrollArea scrollbarSize={6} className={classes.tabsHeader}>
          <DragDropContext
            onDragEnd={({ destination, source }) =>
              destination?.index !== undefined &&
              setTabs((prev) => {
                const result = Array.from(prev);
                const [removed] = result.splice(source.index, 1);
                result.splice(destination.index, 0, removed);
                return result;
              })
            }
          >
            <Droppable droppableId="droppable" direction="horizontal">
              {(provided) => (
                <div
                  ref={provided.innerRef}
                  {...provided.droppableProps}
                  style={{ display: "flex" }}
                >
                  {tabs.map((tab, i) => (
                    <Draggable key={tab.value} draggableId={tab.value} index={i}>
                      {(provided) => (
                        <div
                          ref={provided.innerRef}
                          {...provided.draggableProps}
                          {...provided.dragHandleProps}
                        >
                          <BoardTab
                            tab={tab}
                            tabType={tab.type}
                            setActiveTab={handleSetActiveTab}
                            closeTab={closeTab}
                            renameTab={renameTab}
                            duplicateTab={duplicateTab}
                            selected={activeTab === tab.value}
                          />
                        </div>
                      )}
                    </Draggable>
                  ))}
                  {provided.placeholder}
                  <ActionIcon
                    variant="default"
                    radius={0}
                    onClick={() =>
                      createTab({
                        tab: {
                          name: t("Tab.NewTab"),
                          type: "new",
                        },
                        setTabs,
                        setActiveTab,
                      })
                    }
                    classNames={{
                      root: classes.newTab,
                    }}
                  >
                    <IconPlus />
                  </ActionIcon>
                  <div className={classes.tabsFiller} />
                </div>
              )}
            </Droppable>
          </DragDropContext>
        </ScrollArea>
      )}
      {tabs.map((tab) => (
        <BoardTabPanel key={tab.value} tab={tab} closing={pendingClose === tab.value} />
      ))}
    </Tabs>
  );
}

function BoardTabPanel({ tab, closing }: { tab: Tab; closing: boolean }) {
  const panel = (
    <Tabs.Panel
      value={tab.value}
      h="100%"
      w="100%"
      pb="sm"
      px="xs"
      className={tab.type === "new" ? classes.newTabPanel : undefined}
      bg={tab.type === "new" ? "light-dark(var(--mantine-color-gray-0), transparent)" : undefined}
    >
      <TabSwitch tab={tab} />
    </Tabs.Panel>
  );
  if (tab.type !== "analysis") return panel;

  return (
    <TreeStateProvider id={tab.value}>
      {!closing && <AnalysisAutoSave tab={tab} />}
      {panel}
    </TreeStateProvider>
  );
}

type ViewId = "left" | "topRight" | "bottomRight";

const fullLayout: { [viewId: string]: ReactNode } = {
  left: <div id="left" />,
  topRight: <div id="topRight" />,
  bottomRight: <div id="bottomRight" />,
};

interface WindowsState {
  currentNode: MosaicNode<ViewId> | null;
}

const defaultWideNode: MosaicNode<ViewId> = {
  direction: "row",
  first: "left",
  second: {
    direction: "column",
    first: "topRight",
    second: "bottomRight",
  },
};

const defaultCompactNode: MosaicNode<ViewId> = {
  direction: "column",
  first: "left",
  second: "topRight",
  splitPercentage: 50,
};

const windowsStateAtom = atomWithStorage<WindowsState>("windowsState", {
  currentNode: defaultWideNode,
});

const compactWindowsStateAtom = atomWithStorage<WindowsState>("compactWindowsState", {
  currentNode: defaultCompactNode,
});

function TabSwitch({ tab }: { tab: Tab }) {
  const { ref: containerRef, width } = useElementSize();
  const [isCompact, setIsCompactLayout] = useAtom(isCompactLayoutAtom);

  useEffect(() => {
    // Keep the previous tab's layout until the new panel has been measured.
    if (width > 0) setIsCompactLayout(width < 850);
  }, [width, setIsCompactLayout]);

  const [windowsState, setWindowsState] = useAtom(windowsStateAtom);
  const [compactWindowsState, setCompactWindowsState] = useAtom(compactWindowsStateAtom);

  const currentLayoutNode = isCompact
    ? (compactWindowsState.currentNode ?? defaultCompactNode)
    : (windowsState.currentNode ?? defaultWideNode);

  const handleLayoutChange = useCallback(
    (currentNode: MosaicNode<ViewId> | null) => {
      if (isCompact) {
        setCompactWindowsState({ currentNode });
      } else {
        setWindowsState({ currentNode });
      }
    },
    [isCompact, setCompactWindowsState, setWindowsState],
  );

  return (
    <Box ref={containerRef} w="100%" h="100%">
      {match(tab.type)
        .with("new", () => <NewTabHome id={tab.value} />)
        .with("play", () => (
          <TreeStateProvider id={tab.value}>
            <Mosaic<ViewId>
              renderTile={(id) => fullLayout[id]}
              value={currentLayoutNode}
              onChange={handleLayoutChange}
              resize={{ minimumPaneSizePercentage: 0 }}
            />
            <BoardGame />
          </TreeStateProvider>
        ))
        .with("analysis", () => (
          <>
            <Mosaic<ViewId>
              renderTile={(id) => fullLayout[id]}
              value={currentLayoutNode}
              onChange={handleLayoutChange}
              resize={{ minimumPaneSizePercentage: 0 }}
            />
            <BoardAnalysis />
          </>
        ))
        .with("puzzles", () => (
          <TreeStateProvider id={tab.value}>
            <Mosaic<ViewId>
              renderTile={(id) => fullLayout[id]}
              value={currentLayoutNode}
              onChange={handleLayoutChange}
              resize={{ minimumPaneSizePercentage: 0 }}
            />
            <Puzzles id={tab.value} />
          </TreeStateProvider>
        ))
        .exhaustive()}
    </Box>
  );
}
