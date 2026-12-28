import { resolve, tempDir } from "@tauri-apps/api/path";
import { save } from "@tauri-apps/plugin-dialog";
import { copyFile } from "@tauri-apps/plugin-fs";
import { mutate } from "swr";
import { z } from "zod";
import type { StoreApi } from "zustand";
import { commands } from "@/bindings";
import { type FileMetadata, fileMetadataSchema } from "@/components/files/file";
import type { TreeStoreState } from "@/state/store/tree";
import { getPGN, parsePGN } from "./chess";
import { type GameHeaders, getGameName, type TreeState } from "./treeReducer";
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

const gameOriginSchema = z.discriminatedUnion("kind", [
    z.object({
        kind: z.literal("none"),
    }),
    z.object({
        kind: z.literal("file"),
        file: fileMetadataSchema,
        gameNumber: z.number(),
    }),
    z.object({
        kind: z.literal("temp_file"),
        file: fileMetadataSchema,
        gameNumber: z.number(),
    }),
    z.object({
        kind: z.literal("database"),
        database: z.string(),
        gameId: z.number(),
    }),
]);

export const tabSchema = z.object({
    name: z.string(),
    value: z.string(),
    type: z.enum(["new", "play", "analysis", "puzzles"]),
    gameOrigin: gameOriginSchema,
});

export type GameOrigin = z.infer<typeof gameOriginSchema>;
export type Tab = z.infer<typeof tabSchema>;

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

export function getGameNavigationTarget(
    page: number,
    numGames: number,
    currentGame: number,
): number | null {
    if (numGames <= 0) return null;
    const target = Math.min(Math.max(page, 0), numGames - 1);
    return target === currentGame ? null : target;
}

export function genID() {
    function S4() {
        return (((1 + Math.random()) * 0x10000) | 0).toString(16).substring(1);
    }
    return S4() + S4();
}

export function finishTabImport(
    tabs: Tab[],
    id: string,
    tree: TreeState,
    name: string,
    gameOrigin: GameOrigin = { kind: "none" },
): Tab[] {
    const target = tabs.find((tab) => tab.value === id);
    if (target?.type !== "new") return tabs;
    sessionStorage.setItem(id, JSON.stringify({ version: 0, state: tree }));
    return tabs.map((tab) =>
        tab === target ? { ...tab, name, type: "analysis", gameOrigin } : tab,
    );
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
            if (position) {
                tree.position = position;
            }
        }
        sessionStorage.setItem(id, JSON.stringify({ version: 0, state: tree }));
    }

    setTabs((prev) => {
        const nextTab = {
            ...tab,
            value: id,
            gameOrigin: gameOrigin ?? { kind: "none" },
        };
        if (
            prev.length === 0 ||
            (prev.length === 1 && prev[0].type === "new" && tab.type !== "new")
        ) {
            return [nextTab];
        }
        return [...prev, nextTab];
    });
    setActiveTab(id);
    return id;
}

export async function isInTempDir(filePath: string): Promise<boolean> {
    const tmp = await tempDir();
    const normalize = (p: string) => p.replace(/[\\/]+/g, "/").toLowerCase();
    return normalize(filePath).startsWith(normalize(tmp));
}

export async function deleteGameFromFile(
    tabId: string,
    path: string,
    index: number,
    setTabs: React.Dispatch<React.SetStateAction<Tab[]>>,
): Promise<boolean> {
    try {
        const result = await commands.deleteGame(path, index).catch((error: unknown) => ({
            status: "error" as const,
            error: error instanceof Error ? error.message : String(error),
        }));
        unwrap(result);
    } catch {
        return false;
    }

    setTabs((tabs) =>
        tabs.map((tab) => {
            const origin = tab.gameOrigin;
            if (
                tab.value !== tabId ||
                (origin.kind !== "file" && origin.kind !== "temp_file") ||
                origin.file.path !== path
            )
                return tab;
            const file = { ...origin.file, numGames: origin.file.numGames - 1 };
            return { ...tab, gameOrigin: { ...origin, file } };
        }),
    );
    return true;
}

export function startAutoSave(options: Parameters<typeof saveToFile>[0]) {
    const { store } = options;
    let saving = false;
    let stopped = false;

    async function flush() {
        if (saving || stopped) return;
        saving = true;
        try {
            while (!stopped) {
                const { dirty, report } = store.getState();
                if (!dirty || report.inProgress) break;
                if (!(await saveToFile(options))) break;
            }
        } catch (error) {
            console.error("Autosave failed", error);
        } finally {
            saving = false;
        }
    }

    const unsubscribe = store.subscribe((state, prev) => {
        if (
            state.root !== prev.root ||
            state.headers !== prev.headers ||
            state.report !== prev.report
        )
            void flush();
    });
    void flush();
    return () => {
        stopped = true;
        unsubscribe();
    };
}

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
    const { root, headers } = store.getState();
    function markSaved() {
        const current = store.getState();
        if (current.root === root && current.headers === headers) current.save();
    }
    const pgn = `${getPGN(root, {
        headers,
        comments: true,
        extraMarkups: true,
        glyphs: true,
        variations: true,
    })}\n\n`;

    if (databaseOrigin) {
        unwrap(await commands.writeDbGame(databaseOrigin.database, databaseOrigin.gameId, pgn));
        markSaved();
        await mutate(
            (cacheKey) =>
                cacheKey === "databases" ||
                (Array.isArray(cacheKey) &&
                    [
                        "games",
                        "position-games",
                        "tournament-games",
                        "players",
                        "tournaments",
                        "player-game-info",
                    ].includes(cacheKey[0])),
            undefined,
            { revalidate: true },
        );
        return true;
    }

    if (fileOrigin && !(isTempFile && isUserSave)) {
        filePath = fileOrigin.file.path;
    } else {
        const suggestedName = getDefaultGameFilename(headers) || "Game";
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
    markSaved();
    return true;
}
