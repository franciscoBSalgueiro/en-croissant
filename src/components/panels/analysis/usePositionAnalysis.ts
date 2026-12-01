import { parseUci } from "chessops";
import { INITIAL_FEN, makeFen } from "chessops/fen";
import { useMemo } from "react";
import { match } from "ts-pattern";
import type { ChessopsError } from "@/utils/chessops";
import { positionFromFen, swapMove } from "@/utils/chessops";

export interface PositionAnalysis {
    error: ChessopsError | null;
    isGameOver: boolean;
    isCheck: boolean;
    effectiveThreat: boolean;
    finalFen: string | null;
    searchingFen: string;
    searchingMoves: string[];
}

/**
 * Play `moves` forward from `fen` and derive what the engine should search:
 * when the threat view is on, the opponent is to move, so the search and the
 * board are both swapped.
 */
export function usePositionAnalysis(
    fen: string,
    moves: string[],
    threat: boolean,
): PositionAnalysis {
    const [pos, error] = useMemo(() => {
        const [position, positionError] = positionFromFen(fen);
        if (position) {
            for (const uci of moves) {
                const move = parseUci(uci);
                if (!move) break;
                position.play(move);
            }
        }
        return [position, positionError] as const;
    }, [fen, moves]);

    const isGameOver = pos?.isEnd() ?? false;
    const isCheck = pos?.isCheck() ?? false;
    const effectiveThreat = threat && !isCheck;
    const finalFen = useMemo(() => (pos ? makeFen(pos.toSetup()) : null), [pos]);

    const { searchingFen, searchingMoves } = useMemo(
        () =>
            match(effectiveThreat)
                .with(true, () => ({
                    searchingFen: swapMove(finalFen || INITIAL_FEN),
                    searchingMoves: [],
                }))
                .with(false, () => ({ searchingFen: fen, searchingMoves: moves }))
                .exhaustive(),
        [fen, moves, effectiveThreat, finalFen],
    );

    return {
        error,
        isGameOver,
        isCheck,
        effectiveThreat,
        finalFen,
        searchingFen,
        searchingMoves,
    };
}
