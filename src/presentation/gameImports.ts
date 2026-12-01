import {
    getChessComGameFromUrl,
    getGameFromUrl,
} from "@/application/network-imports/getGameFromUrl";
import { lookupChessComAccount, lookupLichessAccount } from "@/application/accounts/lookupAccount";
import { downloadChessComGames, downloadLichessGames } from "@/application/accounts/downloadGames";
import { createChessComGameAdapter } from "@/adapters/network-imports/chessComGame";
import { createLichessGameAdapter } from "@/adapters/network-imports/lichessGame";
import { createChessComAccountAdapter } from "@/adapters/network-accounts/chessComAccount";
import { createLichessAccountAdapter } from "@/adapters/network-accounts/lichessAccount";
import { createChessComDownloadAdapter } from "@/adapters/network-accounts/chessComDownload";
import {
    tauriAccountFiles,
    tauriAccountLog,
    tauriAccountProgress,
    tauriLichessDownload,
} from "@/adapters/tauri/accountDownloads";
import { tauriNetworkHttp, tauriNetworkLog } from "@/adapters/tauri/networkHttp";
import { apiHeaders } from "@/utils/http";
import { mantineFeedback } from "@/adapters/feedback/mantineFeedback";

const chessCom = createChessComGameAdapter({ http: tauriNetworkHttp, headers: apiHeaders });
const lichess = createLichessGameAdapter(tauriNetworkHttp);
const chessComAccount = createChessComAccountAdapter({
    http: tauriNetworkHttp,
    headers: apiHeaders,
});
const lichessAccount = createLichessAccountAdapter({ http: tauriNetworkHttp, headers: apiHeaders });
const chessComDownload = createChessComDownloadAdapter({
    http: tauriNetworkHttp,
    headers: apiHeaders,
});

const imports = {
    chessCom,
    lichess,
    feedback: mantineFeedback,
    log: tauriNetworkLog,
};

export const gameImports = {
    getGameFromUrl(url: string): Promise<string> {
        return getGameFromUrl(url, imports);
    },
    getChessComGameFromUrl(url: string): Promise<string | null> {
        return getChessComGameFromUrl(url, imports);
    },
    getLichessGame(gameId: string): Promise<string> {
        return lichess.getGame(gameId);
    },
    lookupChessComAccount(username: string) {
        return lookupChessComAccount(username, {
            account: chessComAccount,
            feedback: mantineFeedback,
            log: tauriNetworkLog,
        });
    },
    lookupLichessAccount(input: { username?: string; token?: string }) {
        return lookupLichessAccount(input, {
            account: lichessAccount,
            feedback: mantineFeedback,
            log: tauriNetworkLog,
        });
    },
    downloadChessComGames(username: string, timestamp: number | null) {
        return downloadChessComGames(username, timestamp, {
            provider: chessComDownload,
            files: tauriAccountFiles,
            progress: tauriAccountProgress,
            feedback: mantineFeedback,
            log: tauriAccountLog,
        });
    },
    downloadLichessGames(
        username: string,
        timestamp: number | null,
        games: number,
        token?: string,
    ) {
        return downloadLichessGames(username, timestamp, games, token, tauriLichessDownload);
    },
};
