import { getDefaultStore } from "jotai";
import { beforeEach, expect, test } from "vitest";
import { deckAtomFamily, moveDecks, type PracticeData, removeGameDeck } from "@/state/atoms";

function deck(fen: string): PracticeData {
    return { positions: [], logs: [{ fen } as PracticeData["logs"][number]] };
}

function save(file: string, game: number, fen: string) {
    localStorage.setItem(`deck-${file}-${game}`, JSON.stringify(deck(fen)));
}

function stored(file: string, game: number) {
    const value = localStorage.getItem(`deck-${file}-${game}`);
    return value === null ? null : JSON.parse(value);
}

beforeEach(() => {
    localStorage.clear();
});

test("moveDecks moves every game deck of a renamed file", () => {
    save("/docs/Caro-Kann.pgn", 0, "a");
    save("/docs/Caro-Kann.pgn", 1, "b");
    save("/docs/Caro-Kann.pgn.bak", 0, "other");
    save("/docs/French.pgn", 0, "french");

    moveDecks("/docs/Caro-Kann.pgn", "/docs/Black/Caro-Kann.pgn");

    expect(stored("/docs/Caro-Kann.pgn", 0)).toBeNull();
    expect(stored("/docs/Caro-Kann.pgn", 1)).toBeNull();
    expect(stored("/docs/Black/Caro-Kann.pgn", 0)).toEqual(deck("a"));
    expect(stored("/docs/Black/Caro-Kann.pgn", 1)).toEqual(deck("b"));
    expect(stored("/docs/Caro-Kann.pgn.bak", 0)).toEqual(deck("other"));
    expect(stored("/docs/French.pgn", 0)).toEqual(deck("french"));
});

test("moveDecks moves the decks of files inside a moved directory", () => {
    save("/docs/Black/Caro-Kann.pgn", 0, "unix");
    save("C:\\docs\\Black\\Sicilian.pgn", 2, "windows");
    save("/docs/Black2/Pirc.pgn", 0, "sibling");

    moveDecks("/docs/Black", "/docs/Openings/Black");
    moveDecks("C:\\docs\\Black", "C:\\docs\\Openings\\Black");

    expect(stored("/docs/Openings/Black/Caro-Kann.pgn", 0)).toEqual(deck("unix"));
    expect(stored("C:\\docs\\Openings\\Black\\Sicilian.pgn", 2)).toEqual(deck("windows"));
    expect(stored("/docs/Black/Caro-Kann.pgn", 0)).toBeNull();
    expect(stored("C:\\docs\\Black\\Sicilian.pgn", 2)).toBeNull();
    expect(stored("/docs/Black2/Pirc.pgn", 0)).toEqual(deck("sibling"));
});

test("moveDecks updates mounted deck atoms", () => {
    const store = getDefaultStore();
    save("/docs/Loaded.pgn", 0, "loaded");
    const oldDeck = deckAtomFamily({ file: "/docs/Loaded.pgn", game: 0 });
    const unsubscribe = store.sub(oldDeck, () => {});
    expect(store.get(oldDeck)).toEqual(deck("loaded"));

    moveDecks("/docs/Loaded.pgn", "/docs/Renamed.pgn");

    expect(store.get(oldDeck)).toEqual({ positions: [], logs: [] });
    expect(store.get(deckAtomFamily({ file: "/docs/Renamed.pgn", game: 0 }))).toEqual(
        deck("loaded"),
    );
    unsubscribe();
});

test("removeGameDeck updates mounted deck atoms", () => {
    const store = getDefaultStore();
    save("/docs/Mounted.pgn", 0, "g0");
    save("/docs/Mounted.pgn", 1, "g1");
    const shifted = deckAtomFamily({ file: "/docs/Mounted.pgn", game: 0 });
    const unsubscribe = store.sub(shifted, () => {});
    expect(store.get(shifted)).toEqual(deck("g0"));

    removeGameDeck("/docs/Mounted.pgn", 0);

    expect(store.get(shifted)).toEqual(deck("g1"));
    unsubscribe();
});

test("removeGameDeck drops the deleted game's deck and shifts later decks down", () => {
    save("/docs/Rep.pgn", 0, "g0");
    save("/docs/Rep.pgn", 1, "g1");
    save("/docs/Rep.pgn", 2, "g2");
    save("/docs/Rep.pgn", 3, "g3");
    save("/docs/Other.pgn", 2, "other");

    removeGameDeck("/docs/Rep.pgn", 1);

    expect(stored("/docs/Rep.pgn", 0)).toEqual(deck("g0"));
    expect(stored("/docs/Rep.pgn", 1)).toEqual(deck("g2"));
    expect(stored("/docs/Rep.pgn", 2)).toEqual(deck("g3"));
    expect(stored("/docs/Rep.pgn", 3)).toBeNull();
    expect(stored("/docs/Other.pgn", 2)).toEqual(deck("other"));
});

test("removeGameDeck removes the last game's deck", () => {
    save("/docs/Last.pgn", 0, "g0");
    save("/docs/Last.pgn", 1, "g1");

    removeGameDeck("/docs/Last.pgn", 1);

    expect(stored("/docs/Last.pgn", 0)).toEqual(deck("g0"));
    expect(stored("/docs/Last.pgn", 1)).toBeNull();
});
