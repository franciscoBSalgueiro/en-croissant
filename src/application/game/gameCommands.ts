export type GameCommandResult = { status: "ok" } | { status: "error"; error: string };

export interface GameCommandsPort {
    makeMove(gameId: string, uci: string): Promise<GameCommandResult>;
    takeBack(gameId: string, ply: number | null): Promise<GameCommandResult>;
    resign(gameId: string, color: "white" | "black"): Promise<GameCommandResult>;
    abort(gameId: string): Promise<GameCommandResult>;
}
