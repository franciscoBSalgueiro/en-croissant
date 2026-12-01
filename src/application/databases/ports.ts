import type {
    DatabaseFileEntry,
    DatabaseInfo,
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

export interface DatabaseSearchPort {
    queryGames(
        database: string,
        query: GameQuery,
    ): Promise<DatabaseResult<QueryResponse<NormalizedGame[]>>>;
    queryPlayers(
        database: string,
        query: PlayerQuery,
    ): Promise<DatabaseResult<QueryResponse<Player[]>>>;
    queryTournaments(
        database: string,
        query: TournamentQuery,
    ): Promise<DatabaseResult<QueryResponse<Tournament[]>>>;
    searchPosition(
        database: string,
        query: Omit<GameQuery, "options">,
        tabId: string,
    ): Promise<DatabaseResult<[PositionStats[], NormalizedGame[]]>>;
}

export interface DatabaseCatalogPort {
    listFiles(directory: string): Promise<DatabaseFileEntry[]>;
    resolvePath(directory: string, filename: string): Promise<string>;
    getDatabaseInfo(path: string): Promise<DatabaseInfo>;
}
