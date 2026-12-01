import { makeSquare, parseUci } from "chessops";
import { INITIAL_FEN, makeFen, parseFen } from "chessops/fen";
import { isPawns, parseComment } from "chessops/pgn";
import { makeSan, parseSan } from "chessops/san";
import { ANNOTATION_NAGS, NAG_INFO } from "@/domain/tree/annotation";
import { createNode, defaultTree } from "@/domain/tree/tree";
import type { GameHeaders, TreeState } from "@/domain/tree/types";
import type { PgnToken } from "./types";
import { positionFromFen } from "@/domain/chess";

const MAX_RATING = 32767;

function parseRatingTag(value: string | undefined): number | undefined {
    if (value === undefined) return undefined;
    const trimmed = value.trim();
    const match = /^\+?(\d+)$/.exec(trimmed);
    if (!match) return 0;
    const rating = Number.parseInt(match[1], 10);
    return rating > 0 && rating <= MAX_RATING ? rating : 0;
}

function parseHeaders(tokens: PgnToken[]): GameHeaders {
    const headersN = new Map<string, string>();
    for (const token of tokens) {
        if (token.type === "Header") {
            headersN.set(token.value.tag, token.value.value);
        } else if (token.type === "Outcome") {
            headersN.set("Result", token.value);
        }
    }

    const {
        Black,
        White,
        BlackElo,
        WhiteElo,
        Date,
        UTCTime,
        Site,
        Event,
        Result,
        FEN,
        Round,
        Start,
        Orientation,
        TimeControl,
        Variant,
        ...other
    } = Object.fromEntries(headersN);

    const isValidOutcome = (value: string): value is GameHeaders["result"] =>
        ["*", "1-0", "0-1", "1/2-1/2"].includes(value);
    const isValidOrientation = (value: string): value is "white" | "black" =>
        ["white", "black"].includes(value);

    return {
        id: 0,
        fen: FEN ?? INITIAL_FEN,
        result: isValidOutcome(Result) ? Result : "*",
        black: Black ?? "?",
        white: White ?? "?",
        round: Round ?? "?",
        black_elo: parseRatingTag(BlackElo),
        white_elo: parseRatingTag(WhiteElo),
        date: Date ?? "",
        time: UTCTime,
        site: Site ?? "",
        event: Event ?? "",
        start: JSON.parse(Start ?? "[]"),
        orientation: isValidOrientation(Orientation) ? Orientation : "white",
        time_control: TimeControl,
        variant: Variant,
        other,
    };
}

export function innerParsePgn(
    tokens: PgnToken[],
    fen: string = INITIAL_FEN,
    halfMoves?: number,
): TreeState {
    const tree = defaultTree(fen);
    let root = tree.root;
    let prevNode = root;
    const setup = parseFen(fen).unwrap();
    root.halfMoves = halfMoves ?? (setup.fullmoves - 1) * 2 + (setup.turn === "black" ? 1 : 0);

    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (token.type === "Comment") {
            const comment = parseComment(token.value);
            if (comment.evaluation) {
                root.depth = comment.evaluation.depth ?? null;
                root.score = isPawns(comment.evaluation)
                    ? { value: { type: "cp", value: comment.evaluation.pawns * 100 }, wdl: null }
                    : { value: { type: "mate", value: comment.evaluation.mate }, wdl: null };
            }
            if (comment.shapes.length > 0) {
                root.shapes.push(
                    ...comment.shapes.map((shape) => ({
                        orig: makeSquare(shape.from),
                        dest: shape.from === shape.to ? undefined : makeSquare(shape.to),
                        brush: shape.color,
                    })),
                );
            }
            if (comment.clock !== undefined) root.clock = comment.clock;
            if (comment.emt !== undefined) root.elapsedTime = comment.emt;
            root.comment = [root.comment, comment.text].filter(Boolean).join("\n");
        } else if (token.type === "ParenOpen") {
            const variation: PgnToken[] = [];
            let subvariations = 0;
            i++;
            while (i < tokens.length && (subvariations > 0 || tokens[i].type !== "ParenClose")) {
                if (tokens[i].type === "ParenOpen") subvariations++;
                else if (tokens[i].type === "ParenClose") subvariations--;
                variation.push(tokens[i]);
                i++;
            }
            const newTree = innerParsePgn(variation, prevNode.fen, root.halfMoves - 1);
            if (newTree.root.children.length > 0) {
                const first = newTree.root.children[0];
                first.startingComments = variation
                    .slice(
                        0,
                        variation.findIndex((variationToken) => variationToken.type === "San"),
                    )
                    .filter(
                        (
                            variationToken,
                        ): variationToken is Extract<PgnToken, { type: "Comment" }> =>
                            variationToken.type === "Comment",
                    )
                    .map((variationToken) => variationToken.value);
                prevNode.children.push(first);
            }
        } else if (token.type === "Nag") {
            const annotation = NAG_INFO.get(token.value);
            if (annotation) root.annotations.push(annotation);
            else (root.unknownNags ??= []).push(Number(token.value.slice(1)));
            root.annotations.sort((a, b) => ANNOTATION_NAGS[a] - ANNOTATION_NAGS[b]);
        } else if (token.type === "San") {
            const [position] = positionFromFen(root.fen);
            if (!position) continue;
            let move = parseSan(position, token.value);
            if (!move) {
                move = parseUci(token.value);
                if (!move) continue;
            }
            const san = makeSan(position, move);
            position.play(move);
            root.children.push(
                createNode({
                    fen: makeFen(position.toSetup()),
                    move,
                    san,
                    halfMoves: root.halfMoves + 1,
                }),
            );
            prevNode = root;
            root = root.children[root.children.length - 1];
        } else if (token.type === "Outcome") {
            break;
        }
    }
    return tree;
}

export function parsePgnTokens(tokens: PgnToken[], initialFen?: string): TreeState {
    const headers = parseHeaders(tokens);
    const fen = initialFen?.trim() || headers.fen.trim();
    const tree = innerParsePgn(tokens, fen);
    tree.headers = headers;
    tree.position = headers.start ?? [];
    return tree;
}
