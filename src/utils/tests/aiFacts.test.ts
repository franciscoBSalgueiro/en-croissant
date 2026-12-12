import { expect, test } from "vitest";
import { type BestMoves, type ScoreValue } from "@/bindings";
import {
    decodedBoard,
    gameOverNote,
    materialDelta,
    renderMoveFacts,
    renderPositionFacts,
} from "@/utils/aiFacts";

const FEN_START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const FEN_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

function cp(value: number): ScoreValue {
    return { type: "cp", value };
}

function bm(sanMoves: string[], score: ScoreValue, multipv: number): BestMoves {
    return {
        nodes: 10000,
        depth: 18,
        score: { value: score, wdl: null },
        uciMoves: [],
        sanMoves,
        multipv,
        nps: 1000000,
    };
}

test("decodedBoard lists pieces by square and draws the diagram", () => {
    const board = decodedBoard(FEN_START);
    expect(board).not.toBeNull();
    expect(board).toContain("White to move.");
    expect(board).toContain(
        "White: rook a1, knight b1, bishop c1, queen d1, king e1, bishop f1, knight g1, rook h1, pawn a2, pawn b2, pawn c2, pawn d2, pawn e2, pawn f2, pawn g2, pawn h2",
    );
    expect(board).toContain("8 | r n b q k b n r");
    expect(board).toContain("2 | P P P P P P P P");
    expect(board).toContain("1 | R N B Q K B N R");
    expect(board).toContain("a b c d e f g h");
});

test("decodedBoard returns null for an invalid FEN", () => {
    expect(decodedBoard("not a fen at all")).toBeNull();
});

test("materialDelta measures the change in the material balance", () => {
    // a quiet move changes nothing
    expect(materialDelta(FEN_START, FEN_E4, "white")).toBe(0);
    // a pawn capture is worth a pawn for the mover
    const before = "rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3";
    const after = "rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3";
    expect(materialDelta(before, after, "white")).toBe(1);
    // winning the queen
    const beforeQ = "7k/3q4/8/8/8/8/8/3RK3 w - - 0 1";
    const afterQ = "7k/8/3R4/8/8/8/8/4K3 b - - 0 1";
    expect(materialDelta(beforeQ, afterQ, "white")).toBe(9);
});

test("gameOverNote names how the game ended", () => {
    expect(gameOverNote(FEN_START)).toBeNull();
    expect(gameOverNote("6k1/6Q1/5K2/8/8/8/8/8 b - - 0 1")).toBe("checkmate");
    // a true stalemate (the rook covers g8, the king covers g7/h7; with K vs
    // K alone it would be an insufficient-material draw instead)
    expect(gameOverNote("7k/8/7K/8/8/8/8/6R1 b - - 0 1")).toBe("stalemate");
    // K vs K: insufficient material, a draw even though the kings can move
    expect(gameOverNote("7k/8/6K1/8/8/8/8/8 b - - 0 1")).toBe("a draw");
});

test("renderPositionFacts presents the best move, its line and close alternatives", () => {
    const facts = renderPositionFacts(FEN_START, [
        bm(["Nf3", "Nc6", "Bc4", "Nf6"], cp(25), 1),
        bm(["d4", "e6"], cp(10), 2),
        bm(["a3", "e5"], cp(-60), 3),
    ]);
    expect(facts).toContain("Best move: Nf3 (eval +0.25); principal line: Nf3 Nc6 Bc4 Nf6.");
    expect(facts).toContain("Other moves about as good (within 5 win-% points): d4 (eval +0.10).");
    expect(facts).not.toContain("ONLY good move");
});

test("renderPositionFacts flags positions with a single good move", () => {
    const facts = renderPositionFacts("3k4/8/8/8/8/8/8/4K2Q w - - 0 1", [
        bm(["Qh8#"], { type: "mate", value: 1 }, 1),
        bm(["Qe3"], cp(300), 2),
    ]);
    expect(facts).toContain("essentially the ONLY good move");
});

test("renderPositionFacts returns null without engine lines", () => {
    expect(renderPositionFacts(FEN_START, [])).toBeNull();
});

test("renderMoveFacts classifies a blunder with the engine's preferred alternative", () => {
    const facts = renderMoveFacts({
        ref: "5.e4",
        san: "e4",
        beforeFen: FEN_START,
        afterFen: FEN_E4,
        beforeScore: cp(0),
        afterScore: cp(-250),
        bestBefore: [bm(["Nf3"], cp(5), 1)],
        bestAfter: [bm(["e5"], cp(-250), 1)],
    });
    expect(facts).toContain("5.e4 is classified a blunder");
    expect(facts).toContain("50% to 28%");
    expect(facts).toContain("The engine prefers Nf3 instead (eval +0.05)");
    expect(facts).toContain("Best reply after it: e5.");
    expect(facts).toContain("Material: unchanged by this move.");
});

test("renderMoveFacts recognises the engine's top choice and material gains", () => {
    // White captures a pawn with e4xd5
    const before = "rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3";
    const after = "rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3";
    const facts = renderMoveFacts({
        ref: "3.exd5",
        san: "exd5",
        beforeFen: before,
        afterFen: after,
        beforeScore: cp(10),
        afterScore: cp(30),
        bestBefore: [bm(["exd5"], cp(10), 1)],
        bestAfter: [bm(["d6"], cp(30), 1)],
    });
    expect(facts).toContain("It is the engine's top choice here.");
    expect(facts).toContain("White gains about a pawn");
    expect(facts).toContain("driven by MATERIAL");
});

test("renderMoveFacts falls back to the search scores when no report score exists", () => {
    const facts = renderMoveFacts({
        ref: "1.e4",
        san: "e4",
        beforeFen: FEN_START,
        afterFen: FEN_E4,
        beforeScore: null,
        afterScore: null,
        bestBefore: [bm(["e4"], cp(20), 1)],
        bestAfter: [bm(["e5"], cp(-250), 1)],
    });
    // The swing comes from the two search scores: 52% -> 28%, a blunder
    expect(facts).toContain("is classified a blunder");
    expect(facts).toContain("52% to 28%");
});

test("renderMoveFacts returns null when no score is known at all", () => {
    expect(
        renderMoveFacts({
            ref: "1.e4",
            san: "e4",
            beforeFen: FEN_START,
            afterFen: FEN_E4,
            beforeScore: null,
            afterScore: null,
            bestBefore: null,
            bestAfter: null,
        }),
    ).toBeNull();
});
