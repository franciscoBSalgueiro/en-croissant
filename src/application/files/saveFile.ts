import type { CommandError } from "@/application/errors";
import type { FileMetadata } from "@/application/files/types";
import type { GameOrigin, Tab } from "@/application/tabs/types";
import { getGameName, type GameHeaders } from "@/domain/tree";

export type SaveFileCommandResult = { status: "ok" } | { status: "error"; error: CommandError };

export interface SaveFilePort {
    resolvePath(directory: string, filename: string): Promise<string>;
    choosePath(defaultPath: string): Promise<string | null>;
    copyFile(source: string, destination: string): Promise<void>;
    writeGame(path: string, gameNumber: number, pgn: string): Promise<SaveFileCommandResult>;
    writeDatabaseGame(
        database: string,
        gameId: number,
        pgn: string,
    ): Promise<SaveFileCommandResult>;
}

export interface SaveFileStatePort {
    saveTree(): void;
    updateTabOrigin(tabId: string, origin: GameOrigin): void;
}

export interface SaveFileInput {
    directory: string;
    tab?: Pick<Tab, "value" | "gameOrigin">;
    headers: GameHeaders;
    pgn: string;
    isUserSave?: boolean;
}

export type SaveFileOutcome =
    | { status: "saved" }
    | { status: "cancelled" }
    | { status: "command-error"; error: CommandError };

const INVALID_FILENAME_CHARS = /[\\/:*?"<>|]+/g;

export function getDefaultGameFilename(headers: GameHeaders, now?: Date): string {
    const baseName = getGameName(headers).trim();
    const date = headers.date?.trim() || "";
    const hasUsableBase = baseName.length > 0 && baseName !== "Unknown";
    const hasUsableDate = Boolean(date) && date !== "????.??.??" && date !== "????.??";

    let filename = hasUsableBase ? baseName : "";
    if (hasUsableDate) {
        filename = filename ? `${date}_${filename}` : date;
    }

    filename = filename.replace(INVALID_FILENAME_CHARS, " ").replace(/\s+/g, " ").trim();
    if (filename.length > 0) return filename;

    const iso = (now ?? new Date()).toISOString();
    return `${iso.slice(0, 10)}_${iso.slice(11, 16).replace(":", ".")}_analysis`;
}

export async function saveFile(
    input: SaveFileInput,
    port: SaveFilePort,
    state: SaveFileStatePort,
    now: () => Date = () => new Date(),
): Promise<SaveFileOutcome> {
    const { tab, pgn } = input;
    const origin = tab?.gameOrigin;
    const fileOrigin = origin?.kind === "file" || origin?.kind === "temp_file" ? origin : undefined;
    const databaseOrigin = origin?.kind === "database" ? origin : undefined;
    const isTempFile = origin?.kind === "temp_file";

    if (databaseOrigin) {
        const written = await port.writeDatabaseGame(
            databaseOrigin.database,
            databaseOrigin.gameId,
            pgn,
        );
        if (written.status === "error") return { status: "command-error", error: written.error };
        state.saveTree();
        return { status: "saved" };
    }

    let filePath: string;
    let newOrigin: GameOrigin | undefined;
    if (fileOrigin && !(isTempFile && input.isUserSave)) {
        filePath = fileOrigin.file.path;
    } else {
        const defaultPath = await port.resolvePath(
            input.directory,
            `${getDefaultGameFilename(input.headers, now())}.pgn`,
        );

        const choice = await port.choosePath(defaultPath);
        if (choice === null) return { status: "cancelled" };
        filePath = choice.endsWith(".pgn") ? choice : `${choice}.pgn`;

        if (isTempFile && fileOrigin) {
            await port.copyFile(fileOrigin.file.path, filePath);
        }

        const numGames = isTempFile && fileOrigin ? fileOrigin.file.numGames : 1;
        const file: FileMetadata = {
            type: "file",
            name: filePath,
            path: filePath,
            numGames,
            metadata: { tags: [], type: "game" },
            lastModified: now().getTime(),
        };
        newOrigin = {
            kind: "file",
            gameNumber: fileOrigin?.gameNumber ?? 0,
            file,
        };
    }

    const written = await port.writeGame(filePath, fileOrigin?.gameNumber ?? 0, pgn);
    if (written.status === "error") return { status: "command-error", error: written.error };
    if (newOrigin && tab) state.updateTabOrigin(tab.value, newOrigin);
    state.saveTree();
    return { status: "saved" };
}
