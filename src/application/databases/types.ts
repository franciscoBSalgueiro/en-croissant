import type { Outcome } from "@/domain/tree";
import type { CommandError } from "@/application/errors";

export type SortDirection = "asc" | "desc";
export type GameSort = "id" | "date" | "whiteElo" | "blackElo" | "averageElo" | "ply_count";
export type PlayerSort = "name" | "elo";
export type TournamentSort = "name" | "games_count";
export type Sides = "WhiteBlack" | "BlackWhite" | "Any";

export interface QueryOptions<Sort extends string> {
    skipCount?: boolean | null;
    page?: number | null;
    pageSize?: number | null;
    sort?: Sort | null;
    direction?: SortDirection | null;
}

export interface GameQuery {
    options?: QueryOptions<GameSort> | null;
    player1?: string | null;
    player2?: string | null;
    tournament?: string | null;
    start_date?: string | null;
    end_date?: string | null;
    range1?: [number, number] | null;
    range2?: [number, number] | null;
    sides?: "WhiteBlack" | "BlackWhite" | "Any" | null;
    outcome?: string | null;
    position?: { fen: string; type_: string } | null;
    wanted_result?: string | null;
}

export interface PlayerQuery {
    options: QueryOptions<PlayerSort> & { sort: PlayerSort; direction: SortDirection };
    name?: string | null;
    range?: [number, number] | null;
}

export interface TournamentQuery {
    options?: QueryOptions<TournamentSort> | null;
    name?: string | null;
}

export interface QueryResponse<T> {
    data: T;
    count: number | null;
}

export interface NormalizedGame {
    id: number;
    fen: string;
    event: string;
    site: string;
    date?: string | null;
    time?: string | null;
    round?: string | null;
    white: string;
    white_elo?: number | null;
    black: string;
    black_elo?: number | null;
    result: Outcome;
    ply_count?: number | null;
    moves: string;
    time_control?: string | null;
    other?: Partial<Record<string, string>> | null;
}

export interface Player {
    name: string | null;
    elo: number | null;
}

export interface Tournament {
    name: string | null;
    games_count: number;
}

export interface PositionStats {
    move: string;
    total: number;
    white: number;
    draw: number;
    black: number;
}

export interface PuzzleDatabaseInfo {
    title: string;
    description: string;
    puzzleCount: number;
    storageSize: bigint;
    path: string;
}

export type DatabaseResult<T> =
    | { status: "ok"; data: T }
    | { status: "error"; error: CommandError };

type DatabaseInfoCommon = {
    file: string;
    needs_conversion: boolean;
    title: string;
    description: string;
    player_count: number;
    event_count: number;
    game_count: number;
    storage_size: bigint;
    filename: string;
};

export type DatabaseGameQuery = Omit<GameQuery, "options"> & {
    options?: {
        skipCount: boolean;
        page?: number | null;
        pageSize?: number | null;
        sort: GameSort;
        direction: SortDirection;
    } | null;
};

export type DatabaseInfo =
    | (DatabaseInfoCommon & { type: "success"; downloadLink?: string; filter?: DatabaseGameQuery })
    | (DatabaseInfoCommon & { type: "legacy" })
    | { type: "error"; filename: string; file: string; error: string; indexed: boolean };

export type SuccessDatabaseInfo = Extract<DatabaseInfo, { type: "success" }>;

export type DatabaseFileEntry = { name?: string | null };
