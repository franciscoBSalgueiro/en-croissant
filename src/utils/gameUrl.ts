export const chesscomGamePath = /\/game\/(?:(live|daily)\/)?(\d+)(?:\/|$)/;

const lichessGamePath =
    /^\/(?:game\/export\/)?([a-zA-Z0-9]{8}(?:[a-zA-Z0-9]{4})?)(?:\/(?:white|black))?\/?$/;
const lichessPages = new Set(["analysis", "training", "practice", "featured", "password"]);

export function parseGameUrl(text: string) {
    const input = text.trim().replace(/^(?=(?:www\.)?chess\.com\/)/i, "https://");
    if (!/^https?:\/\/\S+$/i.test(input)) return;
    let url: URL;
    try {
        url = new URL(input);
    } catch {
        return;
    }
    const host = url.hostname.replace(/^www\./, "");
    if (host === "chess.com") {
        return {
            site: "chess.com",
            url: url.href,
            isGame: chesscomGamePath.test(url.pathname),
        } as const;
    }
    if (host === "lichess.org") {
        const gameId = url.pathname.match(lichessGamePath)?.[1];
        if (gameId && !lichessPages.has(gameId)) {
            return { site: "lichess.org", gameId, isGame: true } as const;
        }
    }
}
