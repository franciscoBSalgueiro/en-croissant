import { Chess, type PositionError } from "chessops";
import { type FenError, parseFen } from "chessops/fen";

export type ChessopsError = FenError | PositionError;

export function positionFromFen(fen: string): [Chess, null] | [null, ChessopsError] {
    const [setup, error] = parseFen(fen).unwrap(
        (value) => [value, null],
        (cause) => [null, cause],
    );
    if (error) return [null, error];

    return Chess.fromSetup(setup).unwrap(
        (position) => [position, null],
        (cause) => [null, cause],
    );
}
