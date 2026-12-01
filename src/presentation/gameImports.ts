import {
    getChessComGameFromUrl,
    getGameFromUrl,
} from "@/application/network-imports/getGameFromUrl";
import { createChessComGameAdapter } from "@/adapters/network-imports/chessComGame";
import { createLichessGameAdapter } from "@/adapters/network-imports/lichessGame";
import { tauriNetworkHttp, tauriNetworkLog } from "@/adapters/tauri/networkHttp";
import { apiHeaders } from "@/utils/http";
import { mantineFeedback } from "@/adapters/feedback/mantineFeedback";

const chessCom = createChessComGameAdapter({ http: tauriNetworkHttp, headers: apiHeaders });
const lichess = createLichessGameAdapter(tauriNetworkHttp);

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
};
