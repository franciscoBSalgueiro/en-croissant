import { Result } from "@badrap/result";
import { resolve } from "@tauri-apps/api/path";
import { exists, writeTextFile } from "@tauri-apps/plugin-fs";
import { platform } from "@tauri-apps/plugin-os";
import { defaultGame, makePgn } from "chessops/pgn";
import { getDefaultStore } from "jotai";
import useSWR from "swr";
import { CommandError } from "@/application/errors";
import { openFile as openFileUseCase } from "@/application/files/openFile";
import type { FileMetadata } from "@/application/files/types";
import { tauriFileReader } from "@/adapters/tauri/fileReader";
import { tauriPgnLexer } from "@/adapters/tauri/pgnLexer";
import { tabSessionStore } from "@/adapters/session/tabSessionStore";
import { createJotaiTabsAdapter } from "@/state/adapters/jotaiTabs";
import { unwrap } from "@/utils/unwrap";
import type { Tab } from "@/application/tabs/types";
import { genID } from "./tabs";

export function usePlatform() {
    const r = useSWR("os", async () => {
        return platform();
    });
    return { os: r.data, ...r };
}

function fileOpenDependencies(
    store: ReturnType<typeof getDefaultStore>,
    setters?: {
        setTabs: React.Dispatch<React.SetStateAction<Tab[]>>;
        setActiveTab: React.Dispatch<React.SetStateAction<string | null>>;
    },
) {
    const tabs = createJotaiTabsAdapter(store, setters);
    return {
        files: tauriFileReader,
        lexer: tauriPgnLexer,
        sessions: tabSessionStore,
        tabs,
        recentFiles: {
            add: (recent: { name: string; path: string; type: FileMetadata["metadata"]["type"] }) =>
                tabs.addRecentFile(recent),
        },
        newId: genID,
    };
}

export async function openFileCommandLine(
    file: string | FileMetadata,
    store: ReturnType<typeof getDefaultStore> = getDefaultStore(),
    options?: { gameNumber?: number; pgn?: string },
): Promise<string> {
    return openFileUseCase(
        { file, gameNumber: options?.gameNumber, pgn: options?.pgn },
        fileOpenDependencies(store),
    );
}

export async function openFile(
    file: string | FileMetadata,
    setTabs: React.Dispatch<React.SetStateAction<Tab[]>>,
    setActiveTab: React.Dispatch<React.SetStateAction<string | null>>,
    options?: {
        gameNumber?: number;
        pgn?: string;
    },
): Promise<string> {
    const store = getDefaultStore();
    try {
        return await openFileUseCase(
            { file, gameNumber: options?.gameNumber, pgn: options?.pgn },
            fileOpenDependencies(store, { setTabs, setActiveTab }),
        );
    } catch (cause) {
        if (cause instanceof CommandError) {
            return unwrap<string>({ status: "error", error: cause.rawMessage });
        }
        throw cause;
    }
}

export async function createFile({
    filename,
    filetype,
    pgn,
    dir,
}: {
    filename: string;
    filetype: "game" | "repertoire" | "tournament" | "puzzle" | "other";
    pgn?: string;
    dir: string;
}): Promise<Result<FileMetadata>> {
    const file = await resolve(dir, `${filename}.pgn`);
    if (await exists(file)) {
        return Result.err(Error("File already exists"));
    }
    const metadata = {
        type: filetype,
        tags: [],
    };
    await writeTextFile(file, pgn || makePgn(defaultGame()));
    await writeTextFile(file.replace(".pgn", ".info"), JSON.stringify(metadata));
    let numGames: number;
    try {
        numGames = await tauriFileReader.countGames(file);
    } catch (cause) {
        if (cause instanceof CommandError) {
            return unwrap({ status: "error", error: cause.rawMessage });
        }
        throw cause;
    }
    return Result.ok({
        type: "file",
        name: filename,
        path: file,
        numGames,
        metadata,
        lastModified: Date.now(),
    });
}
