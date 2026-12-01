import { describe, expect, it, vi } from "vitest";
import type { NetworkHttpPort, NetworkResponse } from "@/application/network-imports/ports";
import { createLichessGameAdapter } from "./lichessGame";

const response = (ok: boolean, text = '[Event "Test"]'): NetworkResponse => ({
    ok,
    status: ok ? 200 : 404,
    statusText: ok ? "OK" : "Not Found",
    url: "https://lichess.org/game/export/AbCd1234",
    json: vi.fn(async () => null),
    text: vi.fn(async () => text),
});

describe("Lichess game adapter", () => {
    it("requests the first eight game ID characters and returns PGN text", async () => {
        const http: NetworkHttpPort = { get: vi.fn(async () => response(true)) };
        const adapter = createLichessGameAdapter(http);

        await expect(adapter.getGame("AbCd1234-extra")).resolves.toBe('[Event "Test"]');
        expect(http.get).toHaveBeenCalledWith("https://lichess.org/game/export/AbCd1234");
    });

    it("preserves the error and throw path for non-OK responses", async () => {
        const http: NetworkHttpPort = { get: vi.fn(async () => response(false)) };
        const adapter = createLichessGameAdapter(http);

        await expect(adapter.getGame("game-id-long")).rejects.toThrow(
            "Failed to load lichess game game-id-long - Not Found",
        );
    });
});
