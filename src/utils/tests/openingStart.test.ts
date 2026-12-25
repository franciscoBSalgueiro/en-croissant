import { Chess } from "chessops/chess";
import { INITIAL_FEN, makeFen, parseFen } from "chessops/fen";
import { parseUci } from "chessops";
import { expect, test } from "vitest";
import type { OpeningCatalogEntry } from "@/bindings";
import enUS from "@/translation/en-US.json";
import frFR from "@/translation/fr-FR.json";
import {
    groupOpeningCatalog,
    makeOpeningGameStart,
    resolveOpeningSelection,
} from "../openingStart";

function opening(overrides: Partial<OpeningCatalogEntry> = {}): OpeningCatalogEntry {
    const entry = {
        id: "B00:King's Pawn",
        eco: "B00",
        name: "King's Pawn",
        moves: ["e2e4"],
        finalFen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
        family: "King's Pawn",
        variant: null,
        ...overrides,
    };
    return entry;
}

test("groups openings by family and selects the exact family line", () => {
    const family = opening();
    const variation = opening({
        id: "B00:King's Pawn:Center Game",
        name: "King's Pawn: Center Game",
        family: "King's Pawn",
        variant: "Center Game",
        moves: ["e2e4", "e7e5"],
    });
    const grouped = groupOpeningCatalog([variation, family]);

    expect(grouped).toHaveLength(1);
    expect(grouped[0].defaultOpening).toBe(family);
    expect(grouped[0].variants).toEqual([variation]);
});

test("uses the shortest available line when the family has no standalone record", () => {
    const longer = opening({
        id: "B00:King's Pawn:Long",
        name: "King's Pawn: Long",
        variant: "Long",
        moves: ["e2e4", "e7e5", "g1f3"],
    });
    const shortest = opening({
        id: "B00:King's Pawn:Short",
        name: "King's Pawn: Short",
        variant: "Short",
        moves: ["e2e4", "c7c5"],
    });

    expect(groupOpeningCatalog([longer, shortest])[0].defaultOpening).toBe(shortest);
});

test.each(["human-human", "human-engine", "engine-engine"] as const)(
    "starts a %s game with the opening line and its final side to move",
    () => {
        const selected = opening();
        const start = makeOpeningGameStart(selected, "unused-current-fen", ["d2d4"]);
        let position = Chess.fromSetup(
            parseFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1").unwrap(),
        ).unwrap();

        expect(start.initialFen).toBeNull();
        expect(start.initialMoves).toEqual(selected.moves);
        for (const uci of start.initialMoves) {
            const move = parseUci(uci);
            if (!move || !("from" in move)) throw new Error(`Invalid opening move: ${uci}`);
            position.play(move);
        }

        expect(position.turn).toBe("black");
        expect(makeFen(position.toSetup())).toBe(selected.finalFen);
    },
);

test("preserves a one-move opening line", () => {
    const start = makeOpeningGameStart(opening(), "unused-current-fen", ["d2d4"]);

    expect(start).toEqual({ initialFen: null, initialMoves: ["e2e4"] });
});

test("does not add opening data when no opening is selected", () => {
    expect(makeOpeningGameStart(null, INITIAL_FEN, [])).toEqual({
        initialFen: null,
        initialMoves: [],
    });
    expect(resolveOpeningSelection(groupOpeningCatalog([opening()]), null)).toBeNull();
});

test("preserves a custom setup when no opening is selected", () => {
    const currentFen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
    const currentMoves = ["e2e4"];

    expect(makeOpeningGameStart(null, currentFen, currentMoves)).toEqual({
        initialFen: currentFen,
        initialMoves: currentMoves,
    });
});

test("declares non-empty English and French labels for opening start", () => {
    const keys = [
        "Board.Opponent.StartFromOpening",
        "Board.Opponent.OpeningFamily",
        "Board.Opponent.OpeningVariant",
        "Board.Opponent.OpeningLine",
        "Board.Opponent.LoadingOpenings",
        "Board.Opponent.OpeningCatalogError",
        "Board.Opponent.OpeningSelectionUnavailable",
    ] as const;
    for (const language of [enUS, frFR]) {
        const translations = language.translation as Record<string, string>;
        for (const key of keys) {
            expect(translations[key]).toBeTruthy();
        }
    }
});
