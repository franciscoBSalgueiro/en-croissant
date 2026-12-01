import { describe, expect, it, vi } from "vitest";
import {
    normalizeGameQuery,
    normalizePlayerQuery,
    normalizePositionQuery,
    normalizeTournamentQuery,
    queryGames,
    searchPosition,
} from "../databaseQueries";
import type { DatabaseSearchPort } from "../ports";
import type { GameQuery, PlayerQuery, TournamentQuery } from "../types";

describe("database query policies", () => {
    it("removes sentinel ranges, defaults game sorting, and retains only supported positions", () => {
        const query: GameQuery = {
            player1: "Alice",
            range1: [1000, 4000],
            range2: [5, 10],
            wanted_result: "1-0",
            position: { fen: "fen", type_: "unsupported" },
        };

        expect(normalizeGameQuery(query)).toEqual({
            player1: "Alice",
            range1: undefined,
            player2: undefined,
            range2: [5, 10],
            tournament: undefined,
            sides: undefined,
            outcome: undefined,
            start_date: undefined,
            end_date: undefined,
            position: null,
            options: {
                skipCount: false,
                page: undefined,
                pageSize: undefined,
                sort: "id",
                direction: "desc",
            },
        });
        expect(
            normalizeGameQuery({ ...query, position: { fen: "x", type_: "exact" } }).position,
        ).toEqual({
            fen: "x",
            type_: "exact",
        });
    });

    it("preserves player options and clears the all-ratings sentinel", () => {
        const query: PlayerQuery = {
            options: { skipCount: true, page: 2, pageSize: 40, sort: "elo", direction: "asc" },
            name: "Alice",
            range: [1000, 4000],
        };

        expect(normalizePlayerQuery(query)).toEqual({
            options: { skipCount: true, page: 2, pageSize: 40, sort: "elo", direction: "asc" },
            name: "Alice",
            range: undefined,
        });
    });

    it("applies tournament sort defaults and nulls an empty name", () => {
        const query: TournamentQuery = { name: "", options: { page: 1, pageSize: 20 } };
        expect(normalizeTournamentQuery(query)).toEqual({
            name: null,
            options: {
                skipCount: false,
                page: 1,
                pageSize: 20,
                sort: "games_count",
                direction: "desc",
            },
        });
    });

    it("forces exact position lookup while normalizing rating ranges", () => {
        expect(
            normalizePositionQuery({
                range1: [0, 3000],
                range2: [1200, 2600],
                position: { fen: "", type_: "scoutfish" },
            }),
        ).toEqual({
            range1: undefined,
            range2: [1200, 2600],
            position: { fen: "", type_: "exact" },
        });
    });

    it("routes normalized game requests through the injected search port", async () => {
        const port = {
            queryGames: vi.fn<DatabaseSearchPort["queryGames"]>(async () => ({
                status: "ok" as const,
                data: { data: [], count: 0 },
            })),
        } as unknown as DatabaseSearchPort;

        await queryGames(port, "/db.sqlite", {
            player1: "Alice",
            options: { sort: null, direction: null },
        });

        expect(port.queryGames).toHaveBeenCalledWith(
            "/db.sqlite",
            expect.objectContaining({
                range1: undefined,
                options: expect.objectContaining({
                    sort: "id",
                    direction: "desc",
                    skipCount: false,
                }),
            }),
        );
    });

    it("routes position searches with a forced exact query and tab correlation id", async () => {
        const port = {
            searchPosition: vi.fn<DatabaseSearchPort["searchPosition"]>(async () => ({
                status: "ok" as const,
                data: [[], []],
            })),
        } as unknown as DatabaseSearchPort;

        await searchPosition(
            port,
            "/db.sqlite",
            { position: { fen: "fen", type_: "scoutfish" } },
            "tab-1",
        );

        expect(port.searchPosition).toHaveBeenCalledWith(
            "/db.sqlite",
            expect.objectContaining({ position: { fen: "fen", type_: "exact" } }),
            "tab-1",
        );
    });
});
