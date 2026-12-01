import { tempDir } from "@tauri-apps/api/path";
import { commands } from "@/bindings";
import type { FileReaderPort } from "@/application/files/openFile";
import { commandData } from "./commandResult";

export function createTauriFileReader(
    countPgnGames: typeof commands.countPgnGames = commands.countPgnGames,
    readGames: typeof commands.readGames = commands.readGames,
    getTempDir: typeof tempDir = tempDir,
): FileReaderPort {
    return {
        async countGames(path) {
            return commandData(await countPgnGames(path));
        },
        async readGames(path, from, to) {
            return commandData(await readGames(path, from, to));
        },
        async isTempPath(filePath) {
            const tmp = await getTempDir();
            const normalize = (path: string) => path.replace(/[\\/]+/g, "/").toLowerCase();
            const directory = normalize(tmp);
            const path = normalize(filePath);
            const prefix = directory.endsWith("/") ? directory : `${directory}/`;
            return path === directory || path.startsWith(prefix);
        },
    };
}

export async function isInTempDir(filePath: string): Promise<boolean> {
    const tmp = await tempDir();
    const normalize = (path: string) => path.replace(/[\\/]+/g, "/").toLowerCase();
    const directory = normalize(tmp);
    const path = normalize(filePath);
    const prefix = directory.endsWith("/") ? directory : `${directory}/`;
    return path === directory || path.startsWith(prefix);
}

export const tauriFileReader = createTauriFileReader();
