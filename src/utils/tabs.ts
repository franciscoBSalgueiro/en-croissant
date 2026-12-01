import { resolve } from "@tauri-apps/api/path";
import { save } from "@tauri-apps/plugin-dialog";
import { copyFile } from "@tauri-apps/plugin-fs";
import type { StoreApi } from "zustand";
import { commands } from "@/bindings";
import type { FileMetadata } from "@/application/files/types";
import type { GameOrigin, Tab } from "@/application/tabs/types";
import { placeTab } from "@/application/tabs/placeTab";
import { newTabId } from "@/application/tabs/id";
import { tabSchema } from "@/adapters/session/tabSchema";
import { isInTempDir } from "@/adapters/tauri/fileReader";
import { tabSessionStore } from "@/adapters/session/tabSessionStore";
import type { TreeStoreState } from "@/state/store/tree";
import { getPGN, parsePGN } from "./chess";
import { type GameHeaders, getGameName } from "./treeReducer";
import { unwrap } from "./unwrap";

const INVALID_FILENAME_CHARS = /[\\/:*?"<>|]+/g;

function getDefaultGameFilename(headers: GameHeaders) {
    const baseName = getGameName(headers).trim();
    const date = headers.date?.trim() || "";
    const hasUsableBase = baseName.length > 0 && baseName !== "Unknown";
    const hasUsableDate = Boolean(date) && date !== "????.??.??" && date !== "????.??";

    let filename = hasUsableBase ? baseName : "";
    if (hasUsableDate) {
        filename = filename ? `${date}_${filename}` : date;
    }

    filename = filename.replace(INVALID_FILENAME_CHARS, " ").replace(/\s+/g, " ").trim();

    if (filename.length > 0) {
        return filename;
    }

    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const time = now.toISOString().slice(11, 16).replace(":", ".");
    return `${today}_${time}_analysis`;
}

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
    let filePath: string;
    let newOrigin: GameOrigin | undefined;
    const currentOrigin = tab?.gameOrigin;
    const fileOrigin =
        currentOrigin?.kind === "file" || currentOrigin?.kind === "temp_file"
            ? currentOrigin
            : undefined;
    const databaseOrigin = currentOrigin?.kind === "database" ? currentOrigin : undefined;
    const isTempFile = currentOrigin?.kind === "temp_file";
    const pgn = `${getPGN(store.getState().root, {
        headers: store.getState().headers,
        comments: true,
        extraMarkups: true,
        glyphs: true,
        variations: true,
    })}\n\n`;

    if (databaseOrigin) {
        unwrap(await commands.writeDbGame(databaseOrigin.database, databaseOrigin.gameId, pgn));
        store.getState().save();
        return true;
    }

    if (fileOrigin && !(isTempFile && isUserSave)) {
        filePath = fileOrigin.file.path;
    } else {
        const headers = store.getState().headers;
        const suggestedName = getDefaultGameFilename(headers);
        const defaultPath = await resolve(dir, `${suggestedName}.pgn`);
        const userChoice = await save({
            defaultPath,
            filters: [
                {
                    name: "PGN",
                    extensions: ["pgn"],
                },
            ],
        });
        if (userChoice === null) {
            return false;
        }
        if (userChoice.endsWith(".pgn")) {
            filePath = userChoice;
        } else {
            // on Linux filters for userChoice seemingly don't work
            // so userChoice can end without 'pgn' extension
            filePath = userChoice.concat(".pgn");
        }

        if (isTempFile && fileOrigin) {
            await copyFile(fileOrigin.file.path, filePath);
        }

        const numGames = isTempFile && fileOrigin ? fileOrigin.file.numGames : 1;
        newOrigin = {
            kind: "file",
            gameNumber: fileOrigin?.gameNumber ?? 0,
            file: {
                type: "file",
                name: filePath,
                path: filePath,
                numGames,
                metadata: {
                    tags: [],
                    type: "game",
                },
                lastModified: Date.now(),
            },
        };
    }
    unwrap(await commands.writeGame(filePath, fileOrigin?.gameNumber ?? 0, pgn));
    if (newOrigin && tab) {
        const gameOrigin = newOrigin;
        setTabs((tabs) =>
            tabs.map((item) => (item.value === tab.value ? { ...item, gameOrigin } : item)),
        );
    }
    store.getState().save();
    return true;
}
