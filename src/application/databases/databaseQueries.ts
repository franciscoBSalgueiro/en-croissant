import type { DatabaseSearchPort } from "./ports";
import type {
    DatabaseResult,
    GameQuery,
    NormalizedGame,
    Player,
    PlayerQuery,
    PositionStats,
    QueryResponse,
    Tournament,
    TournamentQuery,
} from "./types";

function normalizeRange(range?: [number, number] | null): [number, number] | undefined {
    if (!range || range[1] - range[0] === 3000) return undefined;
    return range;
}

export function normalizeGameQuery(query: GameQuery): GameQuery {
    const position =
        query.position?.type_ === "exact" || query.position?.type_ === "scoutfish"
            ? query.position
            : null;
    return {
        player1: query.player1,
        range1: normalizeRange(query.range1),
        player2: query.player2,
        range2: normalizeRange(query.range2),
        tournament: query.tournament,
        sides: query.sides,
        outcome: query.outcome,
        start_date: query.start_date,
        end_date: query.end_date,
        position,
        options: {
            skipCount: query.options?.skipCount ?? false,
            page: query.options?.page,
            pageSize: query.options?.pageSize,
            sort: query.options?.sort || "id",
            direction: query.options?.direction || "desc",
        },
    };
}

export function normalizePlayerQuery(query: PlayerQuery): PlayerQuery {
    return {
        options: {
            skipCount: query.options.skipCount || false,
            page: query.options.page,
            pageSize: query.options.pageSize,
            sort: query.options.sort,
            direction: query.options.direction,
        },
        name: query.name,
        range: normalizeRange(query.range),
    };
}

export function normalizeTournamentQuery(query: TournamentQuery): TournamentQuery {
    return {
        options: {
            skipCount: query.options?.skipCount || false,
            page: query.options?.page,
            pageSize: query.options?.pageSize,
            sort: query.options?.sort || "games_count",
            direction: query.options?.direction || "desc",
        },
        name: query.name || null,
    };
}

export function normalizePositionQuery(
    query: Omit<GameQuery, "options">,
): Omit<GameQuery, "options"> {
    return {
        ...query,
        range1: normalizeRange(query.range1),
        range2: normalizeRange(query.range2),
        position: { fen: query.position?.fen || "", type_: "exact" },
    };
}

export function queryGames(
    port: DatabaseSearchPort,
    database: string,
    query: GameQuery,
): Promise<DatabaseResult<QueryResponse<NormalizedGame[]>>> {
    return port.queryGames(database, normalizeGameQuery(query));
}

export function queryPlayers(
    port: DatabaseSearchPort,
    database: string,
    query: PlayerQuery,
): Promise<DatabaseResult<QueryResponse<Player[]>>> {
    return port.queryPlayers(database, normalizePlayerQuery(query));
}

export function queryTournaments(
    port: DatabaseSearchPort,
    database: string,
    query: TournamentQuery,
): Promise<DatabaseResult<QueryResponse<Tournament[]>>> {
    return port.queryTournaments(database, normalizeTournamentQuery(query));
}

export function searchPosition(
    port: DatabaseSearchPort,
    database: string,
    query: Omit<GameQuery, "options">,
    tabId: string,
): Promise<DatabaseResult<[PositionStats[], NormalizedGame[]]>> {
    return port.searchPosition(database, normalizePositionQuery(query), tabId);
}
