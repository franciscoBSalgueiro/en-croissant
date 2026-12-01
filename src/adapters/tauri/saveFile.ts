import { resolve } from "@tauri-apps/api/path";
import { save } from "@tauri-apps/plugin-dialog";
import { copyFile } from "@tauri-apps/plugin-fs";
import { commands } from "@/bindings";
import { CommandError } from "@/application/errors";
import type { SaveFileCommandResult, SaveFilePort } from "@/application/files/saveFile";

type TauriCommandResult = { status: "ok"; data: null } | { status: "error"; error: string };

export interface SaveFileTauriApi {
    resolve(directory: string, filename: string): Promise<string>;
    save(options: {
        defaultPath: string;
        filters: { name: string; extensions: string[] }[];
    }): Promise<string | null>;
    copyFile(source: string, destination: string): Promise<void>;
    writeGame(path: string, gameNumber: number, pgn: string): Promise<TauriCommandResult>;
    writeDatabaseGame(database: string, gameId: number, pgn: string): Promise<TauriCommandResult>;
}

const tauri: SaveFileTauriApi = {
    resolve: (directory, filename) => resolve(directory, filename),
    save: (options) => save(options),
    copyFile: (source, destination) => copyFile(source, destination),
    writeGame: (path, gameNumber, pgn) => commands.writeGame(path, gameNumber, pgn),
    writeDatabaseGame: (database, gameId, pgn) => commands.writeDbGame(database, gameId, pgn),
};

function mapCommandResult(result: TauriCommandResult): SaveFileCommandResult {
    return result.status === "ok"
        ? { status: "ok" }
        : { status: "error", error: new CommandError(result.error) };
}

export function createTauriSaveFileAdapter(api: SaveFileTauriApi = tauri): SaveFilePort {
    return {
        async resolvePath(directory, filename) {
            return api.resolve(directory, filename);
        },
        async choosePath(defaultPath) {
            return api.save({ defaultPath, filters: [{ name: "PGN", extensions: ["pgn"] }] });
        },
        async copyFile(source, destination) {
            await api.copyFile(source, destination);
        },
        async writeGame(path, gameNumber, pgn) {
            return mapCommandResult(await api.writeGame(path, gameNumber, pgn));
        },
        async writeDatabaseGame(database, gameId, pgn) {
            return mapCommandResult(await api.writeDatabaseGame(database, gameId, pgn));
        },
    };
}
