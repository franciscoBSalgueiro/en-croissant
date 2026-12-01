import { resolve } from "@tauri-apps/api/path";
import { readDir } from "@tauri-apps/plugin-fs";
import { commands } from "@/bindings";
import type {
    DatabaseInfo as TauriDatabaseInfo,
    Event as TauriEvent,
    GameQuery as TauriGameQuery,
    NormalizedGame as TauriNormalizedGame,
    Player as TauriPlayer,
    PlayerQuery as TauriPlayerQuery,
    PositionStats as TauriPositionStats,
    QueryResponse as TauriQueryResponse,
    TournamentQuery as TauriTournamentQuery,
} from "@/bindings/generated";
import { CommandError } from "@/application/errors";
import type { DatabaseCatalogPort, DatabaseSearchPort } from "@/application/databases/ports";
import type {
    DatabaseFileEntry,
    DatabaseResult,
    GameQuery,
    PlayerQuery,
    TournamentQuery,
} from "@/application/databases/types";

type TauriResult<T> = { status: "ok"; data: T } | { status: "error"; error: string };

export interface DatabaseTauriApi {
    readDir(path: string): Promise<DatabaseFileEntry[]>;
    resolve(...parts: string[]): Promise<string>;
    getDbInfo(path: string): Promise<TauriResult<TauriDatabaseInfo>>;
    getGames(
        path: string,
        query: TauriGameQuery,
    ): Promise<TauriResult<TauriQueryResponse<TauriNormalizedGame[]>>>;
    getPlayers(
        path: string,
        query: TauriPlayerQuery,
    ): Promise<TauriResult<TauriQueryResponse<TauriPlayer[]>>>;
    getTournaments(
        path: string,
        query: TauriTournamentQuery,
    ): Promise<TauriResult<TauriQueryResponse<TauriEvent[]>>>;
    searchPosition(
        path: string,
        query: TauriGameQuery,
        tabId: string,
    ): Promise<TauriResult<[TauriPositionStats[], TauriNormalizedGame[]]>>;
}

const tauri: DatabaseTauriApi = {
    readDir,
    resolve,
    getDbInfo: commands.getDbInfo,
    getGames: commands.getGames,
    getPlayers: commands.getPlayers,
    getTournaments: commands.getTournaments,
    searchPosition: commands.searchPosition,
};

function fromTauriResult<T, U>(result: TauriResult<T>, convert: (data: T) => U): DatabaseResult<U> {
    return result.status === "ok"
        ? { status: "ok", data: convert(result.data) }
        : { status: "error", error: new CommandError(result.error) };
}

function gameQueryDto(query: GameQuery): TauriGameQuery {
    return {
        player1: query.player1,
        range1: query.range1,
        player2: query.player2,
        range2: query.range2,
        tournament: query.tournament,
        sides: query.sides,
        outcome: query.outcome,
        start_date: query.start_date,
        end_date: query.end_date,
        position: query.position,
        options: query.options
            ? {
                  skipCount: query.options.skipCount ?? false,
                  page: query.options.page,
                  pageSize: query.options.pageSize,
                  sort: query.options.sort || "id",
                  direction: query.options.direction || "desc",
              }
            : null,
    };
}

function playerQueryDto(query: PlayerQuery): TauriPlayerQuery {
    return {
        options: {
            skipCount: query.options.skipCount || false,
            page: query.options.page,
            pageSize: query.options.pageSize,
            sort: query.options.sort,
            direction: query.options.direction,
        },
        name: query.name,
        range: query.range,
    };
}

function tournamentQueryDto(query: TournamentQuery): TauriTournamentQuery {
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

export interface TauriDatabaseAdapter extends DatabaseCatalogPort, DatabaseSearchPort {}

export function createTauriDatabaseAdapter(api: DatabaseTauriApi = tauri): TauriDatabaseAdapter {
    return {
        async listFiles(directory) {
            return api.readDir(directory);
        },
        async resolvePath(directory, filename) {
            return api.resolve(directory, filename);
        },
        async getDatabaseInfo(path) {
            const result = await api.getDbInfo(path);
            if (result.status === "error") {
                return {
                    type: "error",
                    filename: path,
                    file: path,
                    error: result.error,
                    indexed: false,
                };
            }
            return {
                type: result.data.needs_conversion ? "legacy" : "success",
                ...result.data,
                file: path,
            };
        },
        async queryGames(path, query) {
            return fromTauriResult(await api.getGames(path, gameQueryDto(query)), (data) => data);
        },
        async queryPlayers(path, query) {
            return fromTauriResult(
                await api.getPlayers(path, playerQueryDto(query)),
                (data) => data,
            );
        },
        async queryTournaments(path, query) {
            return fromTauriResult(
                await api.getTournaments(path, tournamentQueryDto(query)),
                (data) => data,
            );
        },
        async searchPosition(path, query, tabId) {
            const result = await api.searchPosition(
                path,
                {
                    ...query,
                    position: { fen: query.position?.fen || "", type_: "exact" },
                },
                tabId,
            );
            if (result.status === "error" && result.error === "Search stopped") {
                return Promise.reject();
            }
            return fromTauriResult(result, (data) => data);
        },
    };
}
