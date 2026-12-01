import { describe, expect, it, vi } from "vitest";
import type { NetworkHttpPort, NetworkResponse } from "@/application/network-imports/ports";
import { createLichessAccountAdapter } from "./lichessAccount";

const response = (ok = true): NetworkResponse => ({
    ok,
    status: ok ? 200 : 401,
    statusText: ok ? "OK" : "Unauthorized",
    url: "https://lichess.org/api/account",
    json: vi.fn(async () => ({ id: "player", username: "Player" })),
    text: vi.fn(async () => ""),
});

describe("Lichess account adapter", () => {
    it("uses the username endpoint for public account lookup", async () => {
        const http: NetworkHttpPort = { get: vi.fn(async () => response()) };
        const adapter = createLichessAccountAdapter({
            http,
            headers: () => ({ "User-Agent": "app" }),
        });
        await expect(adapter.getAccount({ username: "Player" })).resolves.toMatchObject({
            kind: "ok",
            account: { id: "player" },
        });
        expect(http.get).toHaveBeenCalledWith("https://lichess.org/api/user/Player", {
            "User-Agent": "app",
        });
    });

    it("uses a bearer token for the authenticated endpoint and maps HTTP failures", async () => {
        const http: NetworkHttpPort = { get: vi.fn(async () => response(false)) };
        const adapter = createLichessAccountAdapter({
            http,
            headers: (extra) => ({ "User-Agent": "app", ...extra }),
        });
        await expect(adapter.getAccount({ token: "secret" })).resolves.toMatchObject({
            kind: "not_found",
            status: 401,
        });
        expect(http.get).toHaveBeenCalledWith("https://lichess.org/api/account", {
            "User-Agent": "app",
            Authorization: "Bearer secret",
        });
    });
});
