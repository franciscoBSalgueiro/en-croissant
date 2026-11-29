import { Chess, parseSquare, parseUci } from "chessops";
import { parseFen } from "chessops/fen";
import { expect, test } from "vitest";
import {
    formatMoveSan,
    getCastlingSquare,
    getLegalCastlingSide,
    playMove,
    positionFromFen,
} from "../chessops";

test("should get the correct castling square in the starting position", () => {
    const setup = parseFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1").unwrap();
    expect(getCastlingSquare(setup, "w", "k")).toBe(parseSquare("h1"));
    expect(getCastlingSquare(setup, "w", "q")).toBe(parseSquare("a1"));
    expect(getCastlingSquare(setup, "b", "k")).toBe(parseSquare("h8"));
    expect(getCastlingSquare(setup, "b", "q")).toBe(parseSquare("a8"));
});

test("should get the correct castling square in FRC 1", () => {
    const setup = parseFen("bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w KQkq - 0 1").unwrap();
    expect(getCastlingSquare(setup, "w", "k")).toBe(parseSquare("h1"));
    expect(getCastlingSquare(setup, "w", "q")).toBe(parseSquare("f1"));
    expect(getCastlingSquare(setup, "b", "k")).toBe(parseSquare("h8"));
    expect(getCastlingSquare(setup, "b", "q")).toBe(parseSquare("f8"));
});

test("should get the correct castling square in FRC 500", () => {
    const setup = parseFen("brqnknrb/pppppppp/8/8/8/8/PPPPPPPP/BRQNKNRB w KQkq - 0 1").unwrap();
    expect(getCastlingSquare(setup, "w", "k")).toBe(parseSquare("g1"));
    expect(getCastlingSquare(setup, "w", "q")).toBe(parseSquare("b1"));
    expect(getCastlingSquare(setup, "b", "k")).toBe(parseSquare("g8"));
    expect(getCastlingSquare(setup, "b", "q")).toBe(parseSquare("b8"));
});

test("should get the correct castling square in FRC 600", () => {
    const setup = parseFen("rqbnkrnb/pppppppp/8/8/8/8/PPPPPPPP/RQBNKRNB w KQkq - 0 1").unwrap();
    expect(getCastlingSquare(setup, "w", "k")).toBe(parseSquare("f1"));
    expect(getCastlingSquare(setup, "w", "q")).toBe(parseSquare("a1"));
    expect(getCastlingSquare(setup, "b", "k")).toBe(parseSquare("f8"));
    expect(getCastlingSquare(setup, "b", "q")).toBe(parseSquare("a8"));
});

test("should get the correct castling square in FRC 608", () => {
    const setup = parseFen("rqnkrnbb/pppppppp/8/8/8/8/PPPPPPPP/RQNKRNBB w EAea - 0 1").unwrap();
    expect(getCastlingSquare(setup, "w", "k")).toBe(parseSquare("e1"));
    expect(getCastlingSquare(setup, "w", "q")).toBe(parseSquare("a1"));
    expect(getCastlingSquare(setup, "b", "k")).toBe(parseSquare("e8"));
    expect(getCastlingSquare(setup, "b", "q")).toBe(parseSquare("a8"));
});

test("illegal moves can be applied without allowing king capture", () => {
    const position = Chess.default();
    const move = parseUci("e2e5")!;

    expect(playMove(position, move)).toBe(false);
    expect(formatMoveSan(position, move, true)).toBe("e5");
    expect(playMove(position, move, true)).toBe(true);
    expect(position.turn).toBe("black");
    expect(position.board.get(parseSquare("e5")!)?.role).toBe("pawn");

    const [kingPosition] = positionFromFen("4k3/8/8/8/8/8/8/K6R w - - 0 1");
    expect(playMove(kingPosition!, parseUci("h1e8")!, true)).toBe(false);
});

test("illegal moves can capture friendly pieces and promote to a selected piece", () => {
    const [capturePosition] = positionFromFen("4k3/8/8/8/8/4P3/8/K6R w - - 0 1");
    expect(capturePosition).not.toBeNull();
    expect(playMove(capturePosition!, parseUci("h1e3")!, true)).toBe(true);
    expect(capturePosition!.board.get(parseSquare("e3")!)?.role).toBe("rook");

    const [promotionPosition] = positionFromFen("4k3/1P6/8/8/8/8/8/4K3 w - - 0 1");
    expect(promotionPosition).not.toBeNull();
    expect(playMove(promotionPosition!, parseUci("b7a8n")!, true)).toBe(true);
    expect(promotionPosition!.board.get(parseSquare("a8")!)?.role).toBe("knight");
});

test("illegal king moves onto a rook square do not become castling", () => {
    const [position] = positionFromFen("4k3/8/8/8/8/8/8/4K2R w K - 0 1");
    expect(position).not.toBeNull();
    const move = parseUci("e1h1")!;
    expect(position!.isLegal(move)).toBe(true);

    expect(formatMoveSan(position!, move, true, true)).toBe("Kxh1");
    expect(playMove(position!, move, true, true)).toBe(true);
    expect(position!.board.get(parseSquare("h1")!)?.role).toBe("king");
    expect(position!.board.get(parseSquare("f1")!)).toBeUndefined();
    expect(position!.turn).toBe("black");
});

test("legal castling destinations can also be recorded as direct king moves", () => {
    const [position] = positionFromFen("4k3/8/8/8/8/8/8/4K2R w K - 0 1");
    const move = parseUci("e1g1")!;

    expect(getLegalCastlingSide(position!, move)).toBe("king");
    expect(formatMoveSan(position!, move, true)).toBe("O-O");
    expect(formatMoveSan(position!, move, true, true)).toBe("Kg1");
    expect(playMove(position!, move, true, true)).toBe(true);
    expect(position!.board.get(parseSquare("g1")!)?.role).toBe("king");
    expect(position!.board.get(parseSquare("h1")!)?.role).toBe("rook");
});

test("illegal SAN disambiguates multiple same-color pieces by their source square", () => {
    const position = Chess.default();

    expect(formatMoveSan(position, parseUci("b1e7")!, true)).toBe("Nb1xe7");
    expect(formatMoveSan(position, parseUci("g1e7")!, true)).toBe("Ng1xe7");
});

test("positions with both kings in check remain usable", () => {
    const [position, error] = positionFromFen("r3k3/4R3/8/8/8/8/8/K7 w - - 0 1");
    expect(error).toBeNull();
    expect(position?.turn).toBe("white");
});
