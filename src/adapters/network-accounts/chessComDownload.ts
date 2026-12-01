import { z } from "zod";
import type { ChessComDownloadPort } from "@/application/accounts/ports";
import type { NetworkHttpPort } from "@/application/network-imports/ports";

const ChessComGames = z.object({
    games: z.array(
        z.object({
            url: z.string(),
            pgn: z.string().nullish(),
            time_control: z.string(),
            end_time: z.number(),
            rated: z.boolean(),
            initial_setup: z.string(),
            fen: z.string(),
            rules: z.string(),
            white: z.object({ rating: z.number(), result: z.string(), username: z.string() }),
            black: z.object({ rating: z.number(), result: z.string(), username: z.string() }),
        }),
    ),
});

export function createChessComDownloadAdapter(deps: {
    http: NetworkHttpPort;
    headers(): Record<string, string>;
}): ChessComDownloadPort {
    return {
        async getArchives(username) {
            const response = await deps.http.get(
                `https://api.chess.com/pub/player/${username}/games/archives`,
                deps.headers(),
            );
            return ((await response.json()) as { archives: string[] }).archives;
        },
        async getGames(archive) {
            const response = await deps.http.get(archive, deps.headers());
            const parsed = ChessComGames.safeParse(await response.json());
            if (!parsed.success) {
                return { kind: "invalid_response", status: response.status, url: response.url };
            }
            return {
                kind: "ok",
                status: response.status,
                url: response.url,
                games: parsed.data.games.map(({ pgn }) => ({ pgn })),
            };
        },
    };
}
