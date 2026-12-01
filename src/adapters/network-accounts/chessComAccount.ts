import { z } from "zod";
import type { ChessComAccountPort } from "@/application/accounts/ports";
import type { NetworkHttpPort } from "@/application/network-imports/ports";

const ChessComPerf = z.object({
    last: z.object({
        rating: z.number(),
        date: z.number(),
        rd: z.number().optional(),
    }),
    record: z.object({
        win: z.number(),
        loss: z.number(),
        draw: z.number(),
    }),
});

const ChessComStatsSchema = z.object({
    chess_daily: ChessComPerf.optional(),
    chess_rapid: ChessComPerf.optional(),
    chess_blitz: ChessComPerf.optional(),
    chess_bullet: ChessComPerf.optional(),
});

export function createChessComAccountAdapter(deps: {
    http: NetworkHttpPort;
    headers(): Record<string, string>;
}): ChessComAccountPort {
    return {
        async getAccount(username) {
            const response = await deps.http.get(
                `https://api.chess.com/pub/player/${username.toLowerCase()}/stats`,
                deps.headers(),
            );
            if (!response.ok) {
                return { kind: "not_found", status: response.status, url: response.url };
            }

            const parsed = ChessComStatsSchema.safeParse(await response.json());
            if (!parsed.success) {
                return {
                    kind: "invalid_response",
                    status: response.status,
                    url: response.url,
                    details: parsed.error.toString(),
                };
            }
            return { kind: "ok", account: parsed.data };
        },
    };
}
