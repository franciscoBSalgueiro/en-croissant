import { Chess } from "chessops";
import { ChildNode, defaultGame, makePgn, type PgnNodeData } from "chessops/pgn";
import { makeSan } from "chessops/san";
import { z } from "zod";
import type {
    ChessComGamePort,
    ChessComGameType,
    NetworkHttpPort,
} from "@/application/network-imports/ports";
import { decodeTCN } from "./tcn";

const chessComGameSchema = z.object({
    game: z.object({
        moveList: z.string(),
        pgnHeaders: z.record(z.string(), z.union([z.string(), z.number()])),
    }),
});

export interface ChessComGameAdapterDeps {
    http: NetworkHttpPort;
    headers(): Record<string, string>;
}

export function createChessComGameAdapter(deps: ChessComGameAdapterDeps): ChessComGamePort {
    return {
        async getGame(gameId: string, gameType: ChessComGameType) {
            const response = await deps.http.get(
                `https://www.chess.com/callback/${gameType}/game/${gameId}`,
                deps.headers(),
            );
            if (!response.ok) {
                return { kind: "not_found", status: response.status, url: response.url };
            }

            const parsed = chessComGameSchema.safeParse(await response.json());
            if (!parsed.success) {
                return {
                    kind: "invalid_response",
                    status: response.status,
                    url: response.url,
                    details: parsed.error.toString(),
                };
            }

            const { moveList, pgnHeaders } = parsed.data.game;
            const moves = moveList.match(/.{1,2}/g);
            if (!moves) return { kind: "ok", pgn: "" };

            const game = defaultGame<PgnNodeData>(
                () =>
                    new Map(
                        Object.entries(pgnHeaders).map(([key, value]) => [key, value.toString()]),
                    ),
            );
            const chess = Chess.default();
            let lastNode = game.moves;
            for (const encodedMove of moves) {
                const move = decodeTCN(encodedMove);
                lastNode.children.push(new ChildNode({ san: makeSan(chess, move) }));
                chess.play(move);
                lastNode = lastNode.children[0];
            }
            return { kind: "ok", pgn: makePgn(game) };
        },
    };
}
