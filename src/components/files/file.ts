import { BaseDirectory, basename, join } from "@tauri-apps/api/path";
import { type DirEntry, exists, readDir, readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { commands } from "@/bindings";
import { fileInfoMetadataSchema, fileMetadataSchema } from "@/adapters/session/tabSchema";
import type { FileInfoMetadata, FileMetadata, FileType } from "@/application/files/types";
import { unwrap } from "@/utils/unwrap";

export { fileInfoMetadataSchema, fileMetadataSchema };
export type { FileInfoMetadata, FileMetadata, FileType };

export type FileData = {
    metadata: FileInfoMetadata;
    games: string[];
};

async function readFileMetadata(path: string): Promise<FileMetadata | null> {
    if (!path.endsWith(".pgn")) {
        return null;
    }
    const metadataPath = path.replace(".pgn", ".info");
    let metadata: FileInfoMetadata;
    if (await exists(metadataPath)) {
        metadata = JSON.parse(await readTextFile(metadataPath));
    } else {
        metadata = {
            type: "other",
            tags: [],
        };
        await writeTextFile(metadataPath, JSON.stringify(metadata));
    }
    const fileMetadata = unwrap(await commands.getFileMetadata(path));
    const numGames = unwrap(await commands.countPgnGames(path));
    return {
        type: "file",
        path,
        name: (await basename(path)).replace(".pgn", ""),
        numGames,
        metadata,
        lastModified: fileMetadata.last_modified,
    };
}

export type Directory = {
    type: "directory";
    children: (FileMetadata | Directory)[];
    path: string;
    name: string;
};

export async function processEntriesRecursively(parent: string, entries: DirEntry[]) {
    const processedEntries = await Promise.all(
        entries.map(async (entry) => {
            if (entry.isFile) {
                return await readFileMetadata(await join(parent, entry.name));
            }
            if (entry.isDirectory) {
                const dir = await join(parent, entry.name);
                const newEntries = await processEntriesRecursively(
                    dir,
                    await readDir(dir, { baseDir: BaseDirectory.AppLocalData }),
                );
                const directory: Directory = {
                    type: "directory",
                    name: entry.name,
                    path: dir,
                    children: newEntries,
                };
                return directory;
            }
            return null;
        }),
    );

    return processedEntries.filter((entry): entry is FileMetadata | Directory => entry !== null);
}
