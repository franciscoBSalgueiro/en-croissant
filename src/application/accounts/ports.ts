export interface ChessComPerf {
    last: { rating: number; date: number; rd?: number };
    record: { win: number; loss: number; draw: number };
}

export interface ChessComStats {
    chess_daily?: ChessComPerf;
    chess_rapid?: ChessComPerf;
    chess_blitz?: ChessComPerf;
    chess_bullet?: ChessComPerf;
}

export interface LichessPerf {
    games: number;
    rating: number;
    rd: number;
    prog: number;
    prov: boolean;
}

export interface LichessAccount {
    id: string;
    username: string;
    perfs?: {
        chess960?: LichessPerf;
        atomic?: LichessPerf;
        racingKings?: LichessPerf;
        ultraBullet?: LichessPerf;
        blitz?: LichessPerf;
        kingOfTheHill?: LichessPerf;
        bullet?: LichessPerf;
        correspondence?: LichessPerf;
        horde?: LichessPerf;
        puzzle?: LichessPerf;
        classical?: LichessPerf;
        rapid?: LichessPerf;
        storm?: { runs: number; score: number };
    };
    createdAt: number;
    disabled: boolean;
    tosViolation: boolean;
    profile: {
        country: string;
        location: string;
        bio: string;
        firstName: string;
        lastName: string;
        fideRating: number;
        uscfRating: number;
        ecfRating: number;
        links: string;
    };
    seenAt: number;
    patron: boolean;
    verified: boolean;
    playTime: { total: number; tv: number };
    title: string;
    url: string;
    playing: string;
    completionRate: number;
    count: {
        all: number;
        rated: number;
        ai: number;
        draw: number;
        drawH: number;
        loss: number;
        lossH: number;
        win: number;
        winH: number;
        bookmark: number;
        playing: number;
        ["import"]: number;
        me: number;
    };
    streaming: boolean;
    followable: boolean;
    following: boolean;
    blocking: boolean;
    followsYou: boolean;
}

export type AccountLookupResult<T> =
    | { kind: "ok"; account: T }
    | { kind: "not_found"; status: number; url: string }
    | { kind: "invalid_response"; status: number; url: string; details: string };

export interface ChessComAccountPort {
    getAccount(username: string): Promise<AccountLookupResult<ChessComStats>>;
}

export interface LichessAccountPort {
    getAccount(input: {
        username?: string;
        token?: string;
    }): Promise<AccountLookupResult<LichessAccount>>;
}

export type ChessComArchiveResult =
    | { kind: "ok"; games: { pgn?: string | null }[]; status: number; url: string }
    | { kind: "invalid_response"; status: number; url: string };

export interface ChessComDownloadPort {
    getArchives(username: string): Promise<string[]>;
    getGames(archive: string): Promise<ChessComArchiveResult>;
}

export interface AccountDownloadFilePort {
    pathFor(filename: string): Promise<string>;
    clear(path: string): void;
    append(path: string, text: string): void;
}

export interface AccountProgressPort {
    emit(id: string, progress: number): void;
}

export interface AccountLogPort {
    info(message: string): void;
    error(message: string): void;
}

export interface LichessDownloadPort {
    download(input: {
        username: string;
        url: string;
        token?: string;
        totalSize: number | null;
    }): Promise<void>;
}
