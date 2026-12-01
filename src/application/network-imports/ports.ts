export interface NetworkResponse {
    ok: boolean;
    status: number;
    statusText: string;
    url: string;
    json(): Promise<unknown>;
    text(): Promise<string>;
}

export interface NetworkHttpPort {
    get(url: string, headers?: Record<string, string>): Promise<NetworkResponse>;
}

export interface NetworkLogPort {
    error(message: string): void;
}

export type ChessComGameType = "live" | "daily";

export type ChessComGameResult =
    | { kind: "ok"; pgn: string }
    | { kind: "not_found"; status: number; url: string }
    | { kind: "invalid_response"; status: number; url: string; details: string };

export interface ChessComGamePort {
    getGame(gameId: string, gameType: ChessComGameType): Promise<ChessComGameResult>;
}

export interface LichessGamePort {
    getGame(gameId: string): Promise<string>;
}
