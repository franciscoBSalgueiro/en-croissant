import { Result } from "@badrap/result";
import { basename, resolve } from "@tauri-apps/api/path";
import { exists, readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { platform } from "@tauri-apps/plugin-os";
import { defaultGame, makePgn } from "chessops/pgn";
import { getDefaultStore } from "jotai";
import useSWR from "swr";
import { commands } from "@/bindings";
import {
    type FileInfoMetadata,
    fileInfoMetadataSchema,
    type FileMetadata,
} from "@/components/files/file";
import { addRecentFileAtom, type RecentFile, tabFamily } from "@/state/atoms";
import { unwrap } from "@/utils/unwrap";
import { parsePGN } from "./chess";
import { createTab, isInTempDir, type Tab } from "./tabs";
import { getGameName } from "./treeReducer";

export function usePlatform() {
    const r = useSWR("os", async () => {
        return platform();
    });
    return { os: r.data, ...r };
}

async function readOptionalMetadata(path: string) {
    if (!/\.pgn$/i.test(path)) return null;
    try {
        const info = await readTextFile(path.replace(/\.pgn$/i, ".info"));
        return fileInfoMetadataSchema.parse(JSON.parse(info));
    } catch {
        // External PGNs may have no readable or valid sidecar.
        return null;
    }
}

export async function openFile(
    file: string | FileMetadata | RecentFile,
    setTabs: React.Dispatch<React.SetStateAction<Tab[]>>,
    setActiveTab: React.Dispatch<React.SetStateAction<string | null>>,
    options?: {
        gameNumber?: number;
        pgn?: string;
    },
) {
    const store = getDefaultStore();
    const gameNumber = options?.gameNumber ?? 0;
    let fileInfo: FileMetadata;
    let isTempOrigin = false;
    let pgn = options?.pgn;
    let tabName: string;

    if (typeof file === "string" || file.type !== "file") {
        const recent = typeof file === "string" ? undefined : file;
        const path = typeof file === "string" ? file : file.path;
        const count = unwrap(await commands.countPgnGames(path));
        isTempOrigin = await isInTempDir(path);
        if (pgn === undefined) {
            pgn = unwrap(await commands.readGames(path, gameNumber, gameNumber))[0];
        }

        const metadata = await readOptionalMetadata(path);
        const name = metadata
            ? (await basename(path)).replace(/\.pgn$/i, "")
            : (recent?.name ?? path);
        fileInfo = {
            type: "file",
            metadata: metadata ?? { tags: [], type: recent?.type ?? "game" },
            name,
            path,
            numGames: count,
            lastModified: Date.now(),
        };

        tabName = name;
        if (!metadata && !recent && pgn) {
            const tree = await parsePGN(pgn);
            tabName = getGameName(tree.headers);
        }
    } else {
        fileInfo = file;
        isTempOrigin = await isInTempDir(file.path);
        if (pgn === undefined) {
            pgn = unwrap(await commands.readGames(file.path, gameNumber, gameNumber))[0];
        }
        tabName = file.name || "Untitled";
    }

    const id = await createTab({
        tab: {
            name: tabName,
            type: "analysis",
        },
        setTabs,
        setActiveTab,
        pgn: pgn || "",
        gameOrigin: {
            kind: isTempOrigin ? "temp_file" : "file",
            file: fileInfo,
            gameNumber,
        },
    });

    if (fileInfo.metadata.type === "repertoire") {
        store.set(tabFamily(id), "practice");
    }

    store.set(addRecentFileAtom, {
        name: tabName,
        path: fileInfo.path,
        type: fileInfo.metadata.type,
    });

    return id;
}

export async function createFile({
    filename,
    filetype,
    pgn,
    dir,
    source,
}: {
    filename: string;
    filetype: "game" | "repertoire" | "tournament" | "puzzle" | "other";
    pgn?: string;
    dir: string;
    source?: FileInfoMetadata["source"];
}): Promise<Result<FileMetadata>> {
    const file = await resolve(dir, `${filename}.pgn`);
    if (await exists(file)) {
        return Result.err(Error("File already exists"));
    }
    const metadata: FileInfoMetadata = {
        type: filetype,
        tags: [],
        ...(source ? { source } : {}),
    };
    await writeTextFile(file, pgn || makePgn(defaultGame()));
    await writeTextFile(file.replace(".pgn", ".info"), JSON.stringify(metadata));
    const numGames = unwrap(await commands.countPgnGames(file));
    return Result.ok({
        type: "file",
        name: filename,
        path: file,
        numGames,
        metadata,
        lastModified: Date.now(),
    });
}
