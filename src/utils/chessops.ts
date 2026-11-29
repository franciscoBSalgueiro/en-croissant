import {
    charToRole,
    Chess,
    type Color,
    isNormal,
    IllegalSetup,
    makeSquare,
    type Move,
    type NormalMove,
    type Piece,
    type PositionError,
    parseSquare,
    parseUci,
    opposite,
    roleToChar,
    type Setup,
    type Square,
    type SquareName,
    SquareSet,
    squareFile,
    squareRank,
} from "chessops";
import { Castles } from "chessops/chess";
import { type FenError, InvalidFen, makeFen, parseFen } from "chessops/fen";
import { makeSan, parseSan } from "chessops/san";
import { squareFromCoords } from "chessops/util";
import { match } from "ts-pattern";

export function positionFromFen(fen: string): [Chess, null] | [null, FenError | PositionError] {
    const [setup, error] = parseFen(fen).unwrap(
        (v) => [v, null],
        (e) => [null, e],
    );
    if (error) {
        return [null, error];
    }

    const [position, positionError] = Chess.fromSetup(setup).unwrap(
        (v) => [v, null],
        (e) => [null, e],
    );
    if (!position && positionError?.message === IllegalSetup.OppositeCheck) {
        const uncheckedPosition = Chess.default();
        uncheckedPosition.board = setup.board.clone();
        uncheckedPosition.pockets = setup.pockets?.clone();
        uncheckedPosition.turn = setup.turn;
        uncheckedPosition.castles = Castles.fromSetup(setup);
        uncheckedPosition.epSquare = setup.epSquare;
        uncheckedPosition.remainingChecks = setup.remainingChecks?.clone();
        uncheckedPosition.halfmoves = setup.halfmoves;
        uncheckedPosition.fullmoves = setup.fullmoves;
        return [uncheckedPosition, null];
    }

    if (positionError) {
        return [null, positionError];
    }
    return [position, null];
}

export function swapMove(fen: string, color?: Color) {
    const setup = parseFen(fen).unwrap();
    if (color) {
        setup.turn = color;
    } else {
        setup.turn = setup.turn === "white" ? "black" : "white";
    }

    return makeFen(setup);
}

export function squareToCoordinates(square: Square, orientation: "white" | "black") {
    let file = squareFile(square) + 1;
    let rank = squareRank(square) + 1;
    if (orientation === "black") {
        file = 9 - file;
        rank = 9 - rank;
    }
    return { file, rank };
}

export function chessopsError(error: PositionError | FenError) {
    return match(error)
        .with({ message: IllegalSetup.Empty }, () => "Errors.EmptyBoard")
        .with({ message: IllegalSetup.Kings }, () => "Errors.InvalidKings")
        .with({ message: IllegalSetup.OppositeCheck }, () => "Errors.OppositeCheck")
        .with({ message: IllegalSetup.PawnsOnBackrank }, () => "Errors.PawnsOnBackrank")
        .with({ message: InvalidFen.Board }, () => "Errors.InvalidBoard")
        .with({ message: InvalidFen.Castling }, () => "Errors.InvalidCastlingRights")
        .with({ message: InvalidFen.EpSquare }, () => "Errors.InvalidEpSquare")
        .with({ message: InvalidFen.Fen }, () => "Errors.InvalidFen")
        .with({ message: InvalidFen.Fullmoves }, () => "Errors.InvalidFullmoves")
        .with({ message: InvalidFen.Halfmoves }, () => "Errors.InvalidHalfmoves")
        .with({ message: InvalidFen.Pockets }, () => "Errors.InvalidPockets")
        .with({ message: InvalidFen.RemainingChecks }, () => "Errors.InvalidRemainingChecks")
        .with({ message: InvalidFen.Turn }, () => "Errors.InvalidTurn")
        .otherwise(() => "Errors.Unknown");
}

export function forceEnPassant(dests: Map<SquareName, SquareName[]>, pos: Chess) {
    const epSquare = pos.epSquare ? makeSquare(pos.epSquare) : undefined;
    if (!epSquare) {
        return dests;
    }
    for (const [from, to] of dests.entries()) {
        let seen = false;
        if (to.includes(epSquare)) {
            seen = true;
            dests.set(from, [epSquare]);
        }
        if (!seen) {
            dests.delete(from);
        }
    }
    return dests;
}

export function getPiecesCount(pos: Chess) {
    return (
        pos.board.pawn.size() +
        pos.board.knight.size() +
        pos.board.bishop.size() +
        pos.board.rook.size() +
        pos.board.queen.size() +
        pos.board.king.size()
    );
}

export function hasCaptures(pos: Chess) {
    const dests = pos.allDests();
    for (const to of dests.values()) {
        for (const square of to) {
            if (pos.board.get(square)) {
                return true;
            }
        }
    }
    return false;
}

export function isOp1(pos: Chess) {
    const whitePawns = pos.board.pawn.intersect(pos.board.white);
    const blackPawns = pos.board.pawn.intersect(pos.board.black);

    // Exclude positions where one side has only a king and at most one pawn
    const whiteSize = pos.board.white.size();
    const blackSize = pos.board.black.size();
    if (whiteSize <= 2 && whitePawns.size() === whiteSize - 1) return false;
    if (blackSize <= 2 && blackPawns.size() === blackSize - 1) return false;

    // Check for at least one opposing pair of pawns
    let shifted = whitePawns.shl64(8);
    let squaresInFront = shifted;
    for (let i = 0; i < 4 && shifted.nonEmpty(); i++) {
        shifted = shifted.shl64(8);
        squaresInFront = squaresInFront.union(shifted);
    }
    return squaresInFront.intersects(blackPawns);
}

export function parseSanOrUci(pos: Chess, sanOrUci: string): Move | null {
    const sanParsed = parseSan(pos, sanOrUci);
    if (sanParsed) {
        return sanParsed;
    }

    const uciParsed = parseUci(sanOrUci);
    if (uciParsed) {
        return uciParsed;
    }

    return null;
}

export function parseMoveNotation(pos: Chess, notation: string): Move | null {
    const standardMove = parseSanOrUci(pos, notation);
    if (standardMove) {
        return standardMove;
    }

    const match = /^([PNBRQK])([a-h][1-8])[-x]([a-h][1-8])(?:=([NBRQ]))?$/.exec(notation);
    if (!match) {
        return null;
    }

    const from = parseSquare(match[2]);
    const to = parseSquare(match[3]);
    if (from === undefined || to === undefined) {
        return null;
    }
    const piece = pos.board.get(from);
    if (!piece || piece.color !== pos.turn || roleToChar(piece.role).toUpperCase() !== match[1]) {
        return null;
    }
    if (pos.board.get(to)?.role === "king") {
        return null;
    }

    const promotion = match[4] ? charToRole(match[4].toLowerCase()) : undefined;
    if (promotion && piece.role !== "pawn") {
        return null;
    }
    return { from, to, promotion };
}

export function formatMoveSan(
    pos: Chess,
    move: Move,
    allowIllegal = false,
    forceIllegal = false,
): string {
    if (forceIllegal && !allowIllegal) {
        return "--";
    }
    if (!isNormal(move)) {
        return pos.isLegal(move) ? makeSan(pos, move) : "--";
    }

    const piece = pos.board.get(move.from);
    if (
        !piece ||
        piece.color !== pos.turn ||
        pos.board.get(move.to)?.role === "king" ||
        !isValidPromotion(move, piece)
    ) {
        return "--";
    }

    const forcedEnPassant =
        piece.role === "pawn" &&
        move.to === pos.epSquare &&
        squareFile(move.from) !== squareFile(move.to);
    if (!forceIllegal && (pos.isLegal(move) || (allowIllegal && forcedEnPassant))) {
        return makeSan(pos, move);
    }
    if (!allowIllegal && !forceIllegal) {
        return "--";
    }

    if (forceIllegal) {
        const to = makeSquare(move.to);
        const target = pos.board.get(move.to);
        if (!to) return "--";
        if (piece.role === "king") {
            const suffix = /[+#]+$/.exec(makeSan(pos, move))?.[0] ?? "";
            return `K${target ? "x" : ""}${to}${suffix}`;
        }
    }
    const san = makeSan(pos, move);
    const sameRoleSquares = Array.from(pos.board)
        .filter(
            ([square, candidate]) =>
                square !== move.from &&
                candidate.color === piece.color &&
                candidate.role === piece.role,
        )
        .map(([square]) => square);
    if (!pos.isLegal(move) && piece.role !== "pawn" && sameRoleSquares.length > 0) {
        const from = makeSquare(move.from);
        const to = makeSquare(move.to);
        if (!from || !to) return "--";
        const pieceLetter = roleToChar(piece.role).toUpperCase();
        const suffix = /[+#]+$/.exec(san)?.[0] ?? "";
        const promotion = move.promotion
            ? `=${roleToChar(move.promotion).toUpperCase()}`
            : "";
        return `${pieceLetter}${from}${san.includes("x") ? "x" : "-"}${to}${promotion}${suffix}`;
    }
    return san;
}

export function playMove(
    pos: Chess,
    move: Move,
    allowIllegal = false,
    forceIllegal = false,
): boolean {
    if (!isNormal(move)) {
        return false;
    }
    const piece = pos.board.get(move.from);
    if (
        !piece ||
        piece.color !== pos.turn ||
        pos.board.get(move.to)?.role === "king" ||
        move.from === move.to ||
        !isValidPromotion(move, piece)
    ) {
        return false;
    }

    const forcedEnPassant =
        piece.role === "pawn" &&
        move.to === pos.epSquare &&
        squareFile(move.from) !== squareFile(move.to);
    if (!forceIllegal && (pos.isLegal(move) || (allowIllegal && forcedEnPassant))) {
        pos.play(move);
        return true;
    }
    if (!allowIllegal) {
        return false;
    }

    const captured = pos.board.get(move.to);
    const isPawn = piece.role === "pawn";

    if (piece.role === "king") {
        pos.castles.castlingRights = pos.castles.castlingRights.diff(
            SquareSet.backrank(piece.color),
        );
    } else if (piece.role === "rook") {
        pos.castles.castlingRights = pos.castles.castlingRights.without(move.from);
    }
    if (captured?.role === "rook") {
        pos.castles.castlingRights = pos.castles.castlingRights.without(move.to);
    }

    pos.board.take(move.from);
    pos.board.take(move.to);
    pos.board.set(move.to, {
        ...piece,
        role: move.promotion ?? piece.role,
        promoted: undefined,
    });

    pos.epSquare = undefined;
    pos.halfmoves = isPawn || captured ? 0 : pos.halfmoves + 1;
    if (pos.turn === "black") {
        pos.fullmoves += 1;
    }
    pos.turn = opposite(pos.turn);
    return true;
}

function isValidPromotion(move: NormalMove, piece: Piece): boolean {
    const promotes = move.to < 8 || move.to >= 56;
    if (!move.promotion) {
        return piece.role !== "pawn" || !promotes;
    }
    return (
        piece.role === "pawn" && promotes && move.promotion !== "king" && move.promotion !== "pawn"
    );
}

export function getCastlingSquare(setup: Setup, color: "w" | "b", side: "q" | "k") {
    const kingSquare = (color === "w" ? setup.board.white : setup.board.black)
        .intersect(setup.board.king)
        .singleSquare();
    if (kingSquare === undefined) {
        return;
    }

    let possibleRookSquares = SquareSet.empty();
    for (let file = 0; file < 8; file++) {
        const newSquare = squareFromCoords(file, squareRank(kingSquare));
        if (newSquare === undefined) {
            continue;
        }
        if (side === "q" && file < squareFile(kingSquare)) {
            possibleRookSquares = possibleRookSquares.set(newSquare, true);
        } else if (side === "k" && file > squareFile(kingSquare)) {
            possibleRookSquares = possibleRookSquares.set(newSquare, true);
        }
    }

    const rookSquares = (color === "w" ? setup.board.white : setup.board.black)
        .intersect(setup.board.rook)
        .intersect(possibleRookSquares);

    return rookSquares.first();
}

export function getLegalCastlingSide(
    pos: Chess,
    move: Move,
): "king" | "queen" | null {
    if (!isNormal(move)) return null;
    const piece = pos.board.get(move.from);
    if (!piece || piece.role !== "king") return null;

    const rank = piece.color === "white" ? 0 : 7;
    const home = squareFromCoords(4, rank);
    if (home === undefined || move.from !== home) return null;

    const kingSide = squareFromCoords(6, rank);
    const queenSide = squareFromCoords(2, rank);
    const side = move.to === kingSide ? "king" : move.to === queenSide ? "queen" : null;
    if (!side) return null;

    const rookSquare = squareFromCoords(side === "king" ? 7 : 0, rank);
    if (
        rookSquare === undefined ||
        !pos.castles.castlingRights.has(rookSquare) ||
        !pos.isLegal(move)
    ) {
        return null;
    }
    return side;
}
