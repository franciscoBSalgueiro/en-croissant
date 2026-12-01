import type { StoreApi } from "zustand";
import { createTauriSaveFileAdapter } from "@/adapters/tauri/saveFile";
import { saveFile as saveFileUseCase } from "@/application/files/saveFile";
import type { FileMetadata } from "@/application/files/types";
import type { GameOrigin, Tab } from "@/application/tabs/types";
import { placeTab } from "@/application/tabs/placeTab";
import { newTabId } from "@/application/tabs/id";
import { tabSchema } from "@/adapters/session/tabSchema";
import { isInTempDir } from "@/adapters/tauri/fileReader";
import { tabSessionStore } from "@/adapters/session/tabSessionStore";
import type { TreeStoreState } from "@/state/store/tree";
import { getPGN, parsePGN } from "./chess";
import type { GameHeaders } from "./treeReducer";
import { unwrap } from "./unwrap";

export { tabSchema };
export type { GameOrigin, Tab };

export function getTabFile(tab?: Tab | null): FileMetadata | undefined {
    if (!tab) return undefined;
    if (tab.gameOrigin.kind === "file" || tab.gameOrigin.kind === "temp_file") {
        return tab.gameOrigin.file;
    }
    return undefined;
}

export function getTabGameNumber(tab?: Tab | null): number {
    if (!tab) return 0;
    if (tab.gameOrigin.kind === "file" || tab.gameOrigin.kind === "temp_file") {
        return tab.gameOrigin.gameNumber;
    }
    return 0;
}

export function isPersistentGameOrigin(tab?: Tab | null): boolean {
    if (!tab) return false;
    return tab.gameOrigin.kind !== "none";
}

export function genID() {
    return newTabId();
}

export async function createTab({
    tab,
    setTabs,
    setActiveTab,
    pgn,
    headers,
    gameOrigin,
    position,
}: {
    tab: Omit<Tab, "value" | "gameOrigin">;
    setTabs: React.Dispatch<React.SetStateAction<Tab[]>>;
    setActiveTab: React.Dispatch<React.SetStateAction<string | null>>;
    pgn?: string;
    headers?: GameHeaders;
    gameOrigin?: GameOrigin;
    position?: number[];
}) {
    const id = genID();

    if (pgn !== undefined) {
        const tree = await parsePGN(pgn, headers?.fen);
        if (headers) {
            tree.headers = {
                ...tree.headers,
                ...headers,
                other: { ...tree.headers.other, ...headers.other },
            };
        }
        if (position !== undefined) {
            tree.position = position;
        }
        tabSessionStore.seed(id, tree);
    }

    const nextTab: Tab = { ...tab, value: id, gameOrigin: gameOrigin ?? { kind: "none" } };
    setTabs((prev) => placeTab(prev, nextTab));
    setActiveTab(id);
    return id;
}

export { isInTempDir };

export async function saveToFile({
    dir,
    tab,
    setTabs,
    store,
    isUserSave,
}: {
    dir: string;
    tab: Tab | undefined;
    setTabs: React.Dispatch<React.SetStateAction<Tab[]>>;
    store: StoreApi<TreeStoreState>;
    isUserSave?: boolean;
}): Promise<boolean> {
    const tree = store.getState();
    const pgn = `${getPGN(tree.root, {
        headers: tree.headers,
        comments: true,
        extraMarkups: true,
        glyphs: true,
        variations: true,
    })}\n\n`;
    const result = await saveFileUseCase(
        { directory: dir, tab, headers: tree.headers, pgn, isUserSave },
        createTauriSaveFileAdapter(),
        {
            saveTree() {
                store.getState().save();
            },
            updateTabOrigin(tabId, origin) {
                setTabs((tabs) =>
                    tabs.map((item) =>
                        item.value === tabId ? { ...item, gameOrigin: origin } : item,
                    ),
                );
            },
        },
    );
    if (result.status === "command-error") {
        return unwrap<boolean>({ status: "error", error: result.error.rawMessage });
    }
    return result.status === "saved";
}
