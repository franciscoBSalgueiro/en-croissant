import { fetch } from "@tauri-apps/plugin-http";
import { createTauriDatabaseAdapter } from "@/adapters/tauri/databases";
import { isDefaultDatabaseInstalled, listDatabases } from "@/application/databases/databaseCatalog";
import {
    normalizeGameQuery,
    queryGames as queryGamesUseCase,
    queryPlayers as queryPlayersUseCase,
    queryTournaments as queryTournamentsUseCase,
    searchPosition as searchPositionUseCase,
} from "@/application/databases/databaseQueries";
import type {
    DatabaseResult,
    DatabaseInfo,
    GameQuery,
    NormalizedGame,
    Player,
    PlayerQuery,
    PositionStats,
    PuzzleDatabaseInfo,
    QueryResponse,
    SuccessDatabaseInfo,
    Sides,
    Tournament,
    TournamentQuery,
} from "@/application/databases/types";
import type { LocalOptions } from "@/components/panels/database/DatabasePanel";
import { getDatabasesDir } from "@/utils/directories";
import { unwrap } from "./unwrap";

export type { SuccessDatabaseInfo };
export { isDefaultDatabaseInstalled, normalizeGameQuery };

const databaseAdapter = createTauriDatabaseAdapter();

function unwrapDatabaseResult<T>(result: DatabaseResult<T>): T {
    if (result.status === "ok") return result.data;
    return unwrap({ status: "error", error: result.error.rawMessage });
}

export type { Sides };

export interface CompleteGame {
    game: NormalizedGame;
    currentMove: number[];
}

export type Speed =
    | "UltraBullet"
    | "Bullet"
    | "Blitz"
    | "Rapid"
    | "Classical"
    | "Correspondence"
    | "Unknown";

export async function query_games(
    db: string,
    query: GameQuery,
): Promise<QueryResponse<NormalizedGame[]>> {
    return unwrapDatabaseResult(await queryGamesUseCase(databaseAdapter, db, query));
}

export async function query_players(
    db: string,
    query: PlayerQuery,
): Promise<QueryResponse<Player[]>> {
    return unwrapDatabaseResult(await queryPlayersUseCase(databaseAdapter, db, query));
}

export async function query_tournaments(
    db: string,
    query: TournamentQuery,
): Promise<QueryResponse<Tournament[]>> {
    return unwrapDatabaseResult(await queryTournamentsUseCase(databaseAdapter, db, query));
}

export async function getDatabases(): Promise<DatabaseInfo[]> {
    return listDatabases(databaseAdapter, await getDatabasesDir());
}

export async function getDefaultPuzzleDatabases(): Promise<
    (PuzzleDatabaseInfo & { downloadLink: string })[]
> {
    const data = await fetch("https://www.encroissant.org/puzzle_databases", {
        method: "GET",
    });
    if (!data.ok) {
        throw new Error("Failed to fetch puzzle databases");
    }
    return (await data.json()) as (PuzzleDatabaseInfo & {
        downloadLink: string;
    })[];
}

export type Opening = PositionStats;

export async function getTournamentGames(file: string, name: string) {
    return await query_games(file, {
        options: {
            direction: "asc",
            sort: "id",
            skipCount: true,
        },
        tournament: name,
    });
}

export async function searchPosition(
    options: LocalOptions,
    tab: string,
): Promise<[PositionStats[], NormalizedGame[]]> {
    const { path, ...queryOptions } = options;
    const result = await searchPositionUseCase(databaseAdapter, path!, queryOptions, tab);
    if (result.status === "error") {
        if (result.error.rawMessage !== "Search stopped") {
            return unwrap({ status: "error", error: result.error.rawMessage });
        }
        return Promise.reject();
    }
    return result.data;
}
