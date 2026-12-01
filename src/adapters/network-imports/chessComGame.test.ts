import { describe, expect, it, vi } from "vitest";
import type { NetworkHttpPort, NetworkResponse } from "@/application/network-imports/ports";
import { createChessComGameAdapter } from "./chessComGame";

function makeResponse(data: unknown, ok = true): NetworkResponse {
    return {
        ok,
        status: ok ? 200 : 404,
        statusText: ok ? "OK" : "Not Found",
        url: "https://www.chess.com/callback/live/game/123",
        json: vi.fn(async () => data),
        text: vi.fn(async () => ""),
    };
}

function makeAdapter(
    data: unknown = { game: { moveList: "mC0K", pgnHeaders: { Event: "Sample" } } },
) {
    const response = makeResponse(data);
    const http: NetworkHttpPort = { get: vi.fn(async () => response) };
    const adapter = createChessComGameAdapter({
        http,
        headers: () => ({ "User-Agent": "test-agent" }),
    });
    return { adapter, http, response };
}

describe("Chess.com game transport adapter", () => {
    it("takes game ID and type, converts valid TCN and response headers to PGN", async () => {
        const { adapter, http, response } = makeAdapter();
        const result = await adapter.getGame("123", "live");

        expect(http.get).toHaveBeenCalledWith("https://www.chess.com/callback/live/game/123", {
            "User-Agent": "test-agent",
        });
        expect(response.json).toHaveBeenCalledOnce();
        expect(result).toMatchObject({ kind: "ok" });
        if (result.kind === "ok") {
            expect(result.pgn).toContain('[Event "Sample"]');
            expect(result.pgn).toContain("1. e4 e5");
        }
    });

    it("uses the requested daily game endpoint and accepts an empty move list", async () => {
        const { adapter, http } = makeAdapter({ game: { moveList: "", pgnHeaders: {} } });
        await expect(adapter.getGame("123", "daily")).resolves.toEqual({ kind: "ok", pgn: "" });
        expect(http.get).toHaveBeenCalledWith("https://www.chess.com/callback/daily/game/123", {
            "User-Agent": "test-agent",
        });
    });

    it("returns typed not-found and invalid-response results", async () => {
        const missing = makeAdapter(undefined);
        vi.mocked(missing.http.get).mockResolvedValue(makeResponse(undefined, false));
        await expect(missing.adapter.getGame("123", "live")).resolves.toEqual({
            kind: "not_found",
            status: 404,
            url: "https://www.chess.com/callback/live/game/123",
        });

        const invalid = makeAdapter({ game: { moveList: 12, pgnHeaders: {} } });
        const result = await invalid.adapter.getGame("123", "live");
        expect(result).toMatchObject({
            kind: "invalid_response",
            status: 200,
            url: "https://www.chess.com/callback/live/game/123",
            details: expect.any(String),
        });
    });

    it("lets transport failures propagate without policy handling", async () => {
        const { adapter, http } = makeAdapter();
        vi.mocked(http.get).mockRejectedValue(new Error("offline"));
        await expect(adapter.getGame("123", "live")).rejects.toThrow("offline");
    });

    it("preserves JSON parsing and TCN conversion rejections", async () => {
        const malformedJson = makeAdapter();
        vi.mocked(malformedJson.response.json).mockRejectedValue(new Error("invalid JSON"));
        await expect(malformedJson.adapter.getGame("123", "live")).rejects.toThrow("invalid JSON");

        const invalidTcn = makeAdapter({ game: { moveList: "\u0000", pgnHeaders: {} } });
        await expect(invalidTcn.adapter.getGame("123", "live")).rejects.toThrow();
    });
});
