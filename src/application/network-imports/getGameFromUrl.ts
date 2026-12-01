import { feedback as feedbackMessages, type FeedbackPort } from "@/application/feedback/feedback";
import type { ChessComGamePort, LichessGamePort, NetworkLogPort } from "./ports";

const excludedLichessPathParts = ["game", "export", "white", "black"];

export interface GetGameFromUrlPorts {
    chessCom: ChessComGamePort;
    lichess: LichessGamePort;
    feedback: FeedbackPort;
    log: NetworkLogPort;
}

export async function getChessComGameFromUrl(
    gameURL: string,
    ports: Pick<GetGameFromUrlPorts, "chessCom" | "feedback" | "log">,
): Promise<string | null> {
    const match = gameURL.match(/.*\/game\/(?:(live|daily)\/)?(\d+)/);
    if (!match) {
        if (gameURL.match(/chess.com\/events/)) {
            ports.log.error(`Event URLs are not supported: ${gameURL}`);
            ports.feedback.fail(null, feedbackMessages.chessComEventUrlNotSupported());
        } else {
            ports.log.error(`Unsupported Chess.com URL format: ${gameURL}`);
            ports.feedback.fail(null, feedbackMessages.chessComUnsupportedUrl());
        }
        return null;
    }

    const gameType = match[1] || "live";
    const gameId = match[2];
    const result = await ports.chessCom.getGame(gameId, gameType as "live" | "daily");
    if (result.kind === "ok") return result.pgn;
    if (result.kind === "not_found") {
        ports.log.error(`Failed to fetch Chess.com game: ${result.status} ${result.url}`);
        ports.feedback.fail(null, feedbackMessages.chessComFetchFailed(gameURL));
        return null;
    }

    ports.log.error(
        `Invalid response for Chess.com game: ${result.status} ${result.url}\n${result.details}`,
    );
    ports.feedback.fail(null, feedbackMessages.chessComInvalidResponse(gameURL));
    return null;
}

export async function getGameFromUrl(url: string, ports: GetGameFromUrlPorts): Promise<string> {
    if (url.includes("chess.com")) {
        const pgn = await getChessComGameFromUrl(url, ports);
        if (pgn === null) throw new Error("Failed to load Chess.com game");
        return pgn;
    }
    if (url.includes("lichess.org")) {
        const gameId = new URL(url).pathname
            .split("/")
            .find((part) => part && !excludedLichessPathParts.includes(part));
        if (!gameId) throw new Error("Failed to load lichess game: invalid URL");
        return ports.lichess.getGame(gameId);
    }
    throw new Error(`Failed to load game from unsupported URL: ${url}`);
}
