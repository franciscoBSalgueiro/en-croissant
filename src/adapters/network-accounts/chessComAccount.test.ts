import { describe, expect, it, vi } from "vitest";
import type { NetworkHttpPort, NetworkResponse } from "@/application/network-imports/ports";
import { createChessComAccountAdapter } from "./chessComAccount";

const response = (data: unknown, ok = true): NetworkResponse => ({
    ok,
    status: ok ? 200 : 404,
    statusText: ok ? "OK" : "Not Found",
    url: "https://api.chess.com/pub/player/player/stats",
    json: vi.fn(async () => data),
    text: vi.fn(async () => ""),
});

describe("Chess.com account adapter", () => {
    it("normalizes the username and maps a valid stats DTO", async () => {
        const http: NetworkHttpPort = {
            get: vi.fn(async () =>
                response({
                    chess_blitz: {
                        last: { rating: 1800, date: 1 },
                        record: { win: 1, loss: 2, draw: 3 },
                    },
                }),
            ),
        };
        const adapter = createChessComAccountAdapter({ http, headers: () => ({}) });
        await expect(adapter.getAccount("Player")).resolves.toMatchObject({
            kind: "ok",
            account: { chess_blitz: { last: { rating: 1800 } } },
        });
        expect(http.get).toHaveBeenCalledWith("https://api.chess.com/pub/player/player/stats", {});
    });

    it("returns typed not-found and invalid DTO results", async () => {
        const http: NetworkHttpPort = { get: vi.fn(async () => response({}, false)) };
        const adapter = createChessComAccountAdapter({ http, headers: () => ({}) });
        await expect(adapter.getAccount("player")).resolves.toMatchObject({ kind: "not_found" });
        vi.mocked(http.get).mockResolvedValue(response({ chess_blitz: { last: {}, record: {} } }));
        await expect(adapter.getAccount("player")).resolves.toMatchObject({
            kind: "invalid_response",
            details: expect.any(String),
        });
    });
});
