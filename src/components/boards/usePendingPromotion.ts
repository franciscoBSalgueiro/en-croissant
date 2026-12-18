import type { NormalMove } from "chessops";
import { useState } from "react";

export function usePendingPromotion(fen: string) {
    const [pending, setPending] = useState<{ fen: string; move: NormalMove } | null>(null);

    if (pending && pending.fen !== fen) {
        setPending(null);
    }

    function setPendingMove(move: NormalMove | null) {
        setPending(move ? { fen, move } : null);
    }

    return [pending?.move ?? null, setPendingMove] as const;
}
