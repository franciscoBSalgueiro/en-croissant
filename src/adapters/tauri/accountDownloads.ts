import { resolve } from "@tauri-apps/api/path";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { error, info } from "@tauri-apps/plugin-log";
import { commands, events } from "@/bindings";
import type {
    AccountDownloadFilePort,
    AccountLogPort,
    AccountProgressPort,
    LichessDownloadPort,
} from "@/application/accounts/ports";
import { getDatabasesDir } from "@/utils/directories";

export const tauriAccountFiles: AccountDownloadFilePort = {
    async pathFor(filename) {
        return resolve(await getDatabasesDir(), filename);
    },
    clear(path) {
        void writeTextFile(path, "", { append: false });
    },
    append(path, text) {
        void writeTextFile(path, text, { append: true });
    },
};

export const tauriAccountProgress: AccountProgressPort = {
    emit(id, progress) {
        events.progressEvent.emit({ id, progress, finished: false });
    },
};

export const tauriAccountLog: AccountLogPort = {
    info(message) {
        void info(message);
    },
    error(message) {
        void error(message);
    },
};

export const tauriLichessDownload: LichessDownloadPort = {
    async download({ username, url, token, totalSize }) {
        const path = await resolve(await getDatabasesDir(), `${username}_lichess.pgn`);
        await commands.downloadFile(
            `lichess_${username}`,
            url,
            path,
            token ?? null,
            null,
            totalSize,
        );
    },
};
