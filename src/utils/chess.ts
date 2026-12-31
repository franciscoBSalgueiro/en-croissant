import type { DrawShape } from "@lichess-org/chessground/draw";
import {
    type Color,
    type Move,
    makeSquare,
    makeUci,
    parseSquare,
    parseUci,
    type Role,
    roleToChar,
    type Square,
} from "chessops";
import { type Chess, normalizeMove } from "chessops/chess";
import { INITIAL_FEN, makeFen, parseFen } from "chessops/fen";
import { isPawns, parseComment } from "chessops/pgn";
import { makeSan, parseSan } from "chessops/san";
import { commands, type Outcome, type Score, type Token } from "@/bindings";
import { ANNOTATION_INFO, isBasicAnnotation, NAG_INFO } from "./annotation";
import { parseSanOrUci, positionFromFen } from "./chessops";
import { harmonicMean, isPrefix, mean } from "./misc";
import { formatScore, getAccuracy, getCPLoss, INITIAL_SCORE, resolveMateScore } from "./score";
import {
    createNode,
    defaultTree,
    type GameHeaders,
    type TreeNode,
    type TreeState,
} from "./treeReducer";
import { unwrap } from "./unwrap";

export interface BestMoves {
    depth: number;
    score: Score;
    uciMoves: string[];
    sanMoves: string[];
    multipv: number;
    nps: number;
}

export interface MoveAnalysis {
    best: BestMoves[];
    novelty: boolean;
    is_sacrifice: boolean;
}

// copied from chessops
export const makeClk = (seconds: number): string => {
    let s = Math.max(0, seconds);
    const hours = Math.floor(s / 3600);
    const minutes = Math.floor((s % 3600) / 60);
    s = (s % 3600) % 60;
    return `${hours}:${minutes.toString().padStart(2, "0")}:${s.toLocaleString("en", {
        minimumIntegerDigits: 2,
        maximumFractionDigits: 3,
    })}`;
};

export function getMoveText(
    tree: TreeNode,
    opt: {
        glyphs: boolean;
        comments: boolean;
        extraMarkups: boolean;
        isFirst?: boolean;
    },
): string {
    const isBlack = tree.halfMoves % 2 === 0;
    const moveNumber = Math.ceil(tree.halfMoves / 2);
    let moveText = opt.comments
        ? (tree.startingComments ?? []).map((comment) => `{${comment}} `).join("")
        : "";

    if (tree.san) {
        if (isBlack) {
            if (opt.isFirst) {
                moveText += `${moveNumber}... `;
            }
        } else {
            moveText += `${moveNumber}. `;
        }
        moveText += tree.san;
        if (opt.glyphs) {
            for (const annotation of tree.annotations) {
                if (annotation === "") continue;
                // Numeric glyphs remain unambiguous when a move has several.
                moveText += ` $${ANNOTATION_INFO[annotation].nag}`;
            }
        }
        if (opt.glyphs) {
            for (const nag of tree.unknownNags ?? []) moveText += ` $${nag}`;
        }
        moveText += " ";
    }

    if (opt.comments || opt.extraMarkups) {
        let content = "{";

        if (opt.extraMarkups) {
            if (tree.score !== null) {
                if (tree.score.value.type === "cp") {
                    content += `[%eval ${formatScore(tree.score.value)}${tree.depth !== null ? `,${tree.depth}` : ""}] `;
                } else {
                    content += `[%eval #${tree.score.value.value}${tree.depth !== null ? `,${tree.depth}` : ""}] `;
                }
            }
            if (tree.elapsedTime !== undefined) {
                content += `[%emt ${makeClk(tree.elapsedTime)}] `;
            }
            if (tree.clock !== undefined) {
                content += `[%clk ${makeClk(tree.clock)}] `;
            }
        }

        if (opt.extraMarkups && tree.shapes.length > 0) {
            const squares = tree.shapes.filter((shape) => shape.dest === undefined);
            const arrows = tree.shapes.filter((shape) => shape.dest !== undefined);

            if (squares.length > 0) {
                content += `[%csl ${squares
                    .map((shape) => {
                        return shape.brush![0].toUpperCase() + shape.orig;
                    })
                    .join(",")}]`;
            }
            if (arrows.length > 0) {
                content += `[%cal ${arrows
                    .map((shape) => {
                        return shape.brush![0].toUpperCase() + shape.orig + shape.dest;
                    })
                    .join(",")}]`;
            }
        }

        if (opt.comments && tree.comment !== "") {
            content += tree.comment;
        }
        content += "} ";

        if (content !== "{} ") {
            moveText += content;
        }
    }
    return moveText;
}

export function getLastMainlinePosition(root: TreeNode): number[] {
    const position = [];
    for (let node = root; node.children.length > 0; node = node.children[0]) {
        if (node.move) {
            position.push(0);
        }
    }
    return position;
}

// The square a move lands on, as shown on the board. chessops records castling
// as the king moving onto its rook, so castling (with or without a check or
// mate suffix) is mapped to the king's destination instead.
export function getMoveDestination(
    node: Pick<TreeNode, "san" | "halfMoves" | "move">,
): Square | undefined {
    const san = node.san?.replace(/[+#]+$/, "");
    if (san === "O-O") return parseSquare(node.halfMoves % 2 === 1 ? "g1" : "g8");
    if (san === "O-O-O") return parseSquare(node.halfMoves % 2 === 1 ? "c1" : "c8");
    return node.move?.to;
}

export function getMainLine(root: TreeNode): string[] {
    return getVariationLine(root, getLastMainlinePosition(root), true);
}

export function uciNormalize(chess: Chess, move: Move) {
    const frcMove = normalizeMove(chess, move);
    return makeUci(frcMove);
}

export function getVariationLine(
    root: TreeNode,
    position: number[],
    includeLastMove = false,
): string[] {
    const moves = [];
    let node = root;
    const [chess] = positionFromFen(root.fen);
    if (!chess) {
        return [];
    }
    for (const pos of position) {
        const child = node.children[pos];
        if (!child) break;
        node = child;
        if (node.move) {
            moves.push(uciNormalize(chess, node.move));
            chess.play(node.move);
        }
    }
    if (includeLastMove && node.children.length > 0) {
        moves.push(uciNormalize(chess, node.children[0].move!));
    }
    return moves;
}

/** Highest rating representable by the database `SMALLINT` rating columns. */
const MAX_RATING = 32767;

function formatRatingTag(rating: number): string {
    return Number.isInteger(rating) && rating > 0 && rating <= MAX_RATING ? `${rating}` : "-";
}

export interface PgnDateParts {
    year?: string;
    month?: string;
    day?: string;
}

const PGN_DATE_PART_SEPARATOR = /[./-]/;

function normalizeDatePart(value: string | undefined, length: 2 | 4): string | undefined {
    if (value === undefined) return undefined;
    if (/^\?+$/.test(value)) return "?".repeat(length);
    if (!/^\d{1,4}$/.test(value)) return undefined;
    return value.padStart(length, "0");
}

/**
 * Parses the date components used by PGN tags. Unknown components are written
 * as `?` in PGN, so a year-only date is represented as `YYYY.??.??`.
 */
export function parsePgnDate(value?: string | null): PgnDateParts | null {
    const trimmed = value?.trim();
    if (!trimmed) return null;

    const parts = trimmed.split(PGN_DATE_PART_SEPARATOR);
    if (parts.length < 1 || parts.length > 3 || parts.some((part) => part.length === 0)) {
        return null;
    }

    const [rawYear, rawMonth, rawDay] = parts;
    const year = normalizeDatePart(rawYear, 4);
    const month = normalizeDatePart(rawMonth, 2);
    const day = normalizeDatePart(rawDay, 2);

    if (!year && !month && !day) return null;
    return { year, month, day };
}

/**
 * Canonicalizes a PGN date without discarding malformed values. Missing
 * components become `?`; values that do not look like a date are returned
 * unchanged so that imports never silently lose the original tag.
 */
export function normalizePgnDate(value?: string | null): string | undefined {
    const trimmed = value?.trim();
    if (!trimmed) return undefined;

    const parts = parsePgnDate(trimmed);
    if (!parts) return trimmed;

    return [parts.year ?? "????", parts.month ?? "??", parts.day ?? "??"].join(".");
}

export function isCompletePgnDate(value?: string | null): value is string {
    const normalized = normalizePgnDate(value);
    const match = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(normalized ?? "");
    if (!match) return false;

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));

    return (
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day
    );
}

/**
 * Formats only the date precision that is actually known. Year-only PGN dates
 * therefore render as `YYYY`, while complete dates keep `YYYY.MM.DD`.
 */
export function formatPgnDate(value?: string | null): string {
    const trimmed = value?.trim();
    if (!trimmed) return "";

    const parts = parsePgnDate(trimmed);
    if (!parts) return trimmed;

    const normalized = normalizePgnDate(trimmed)!;
    const hasKnownYear = Boolean(parts.year && parts.year !== "????");
    const hasKnownMonth = Boolean(parts.month && parts.month !== "??");
    const hasKnownDay = Boolean(parts.day && parts.day !== "??");

    if (hasKnownYear && hasKnownMonth && hasKnownDay) {
        // Keep invalid numeric dates visible instead of reducing or correcting them.
        return normalized;
    }
    if (hasKnownYear && hasKnownMonth) {
        return `${parts.year}.${parts.month}`;
    }
    if (hasKnownYear) {
        return parts.year!;
    }
    // Preserve unusual dates such as `????.05.03` instead of hiding them.
    if (hasKnownMonth || hasKnownDay) {
        return normalized;
    }
    return "";
}

export function headersToPGN(game: GameHeaders): string {
    const tags: Record<string, string> = {
        ...Object.fromEntries(
            Object.entries(game.other ?? {}).filter(
                (entry): entry is [string, string] => entry[1] !== undefined,
            ),
        ),
        Event: game.event || "?",
        Site: game.site || "?",
        Date: normalizePgnDate(game.date) || "????.??.??",
        Round: game.round || "?",
        White: game.white || "?",
        Black: game.black || "?",
        Result: game.result,
    };
    if (game.time) tags.UTCTime = game.time;
    if (game.white_elo != null) tags.WhiteElo = formatRatingTag(game.white_elo);
    if (game.black_elo != null) tags.BlackElo = formatRatingTag(game.black_elo);
    if (game.start?.length) tags.Start = JSON.stringify(game.start);
    if (game.orientation) tags.Orientation = game.orientation;
    if (game.time_control) tags.TimeControl = game.time_control;
    if (game.white_time_control) tags.WhiteTimeControl = game.white_time_control;
    if (game.black_time_control) tags.BlackTimeControl = game.black_time_control;
    if (game.eco) tags.ECO = game.eco;
    if (game.variant) tags.Variant = game.variant;
    const roster = ["Event", "Site", "Date", "Round", "White", "Black", "Result"];
    const order = [...roster, ...Object.keys(tags).filter((key) => !roster.includes(key))];
    return order
        .map((key) => {
            const value = tags[key].replaceAll("\\", "\\\\").replaceAll('"', '\\"');
            return `[${key} "${value}"]\n`;
        })
        .join("");
}

export function defaultPGN() {
    return `[Event "?"]\n[Site "?"]\n[Date "????.??.??"]\n[Round "?"]\n[White "?"]\n[Black "?"]\n[Result "*"]\n\n*`;
}

export function getPGN(
    tree: TreeNode,
    {
        headers,
        glyphs,
        comments,
        variations,
        extraMarkups,
        root = true,
        path = null,
    }: {
        headers: GameHeaders | null;
        glyphs: boolean;
        comments: boolean;
        variations: boolean;
        extraMarkups: boolean;
        root?: boolean;
        path?: number[] | null;
    },
): string {
    if (path && path.length === 0) {
        return "";
    }
    let pgn = "";
    if (headers) {
        pgn += headersToPGN(headers);
    }
    if (root && tree.fen !== INITIAL_FEN) {
        pgn += '[SetUp "1"]\n';
        pgn += `[FEN "${tree.fen}"]\n`;
    }
    pgn += "\n";
    if (root && tree.comment !== null) {
        pgn += `${getMoveText(tree, {
            glyphs,
            comments,
            extraMarkups,
        })}`;
    }
    const variationsPGN = variations
        ? tree.children.slice(1).map(
              (variation) =>
                  `${getMoveText(variation, {
                      glyphs,
                      comments,
                      extraMarkups,
                      isFirst: true,
                  })} ${getPGN(variation, {
                      headers: null,
                      glyphs,
                      comments,
                      variations,
                      extraMarkups,
                      root: false,
                      path: null,
                  })}`,
          )
        : [];
    if (tree.children.length > 0) {
        const child = tree.children[path ? path[0] : 0];
        pgn += getMoveText(child, {
            glyphs: glyphs,
            comments,
            extraMarkups,
            isFirst: root,
        });
    }
    if (!path) {
        for (const variation of variationsPGN) {
            pgn += ` (${variation}) `;
        }
    }

    if (tree.children.length > 0) {
        pgn += getPGN(tree.children[path ? path[0] : 0], {
            headers: null,
            glyphs,
            comments,
            variations,
            extraMarkups,
            root: false,
            path: path ? path.slice(1) : null,
        });
    }
    if (root && headers) {
        pgn += ` ${headers.result}`;
    }
    return pgn.trim();
}

export function parseKeyboardMove(san: string, fen: string) {
    function cleanSan(san: string) {
        // Normalize castling: O, o, or 0 with optional hyphens
        if (/^[oO0]-?[oO0]-?[oO0]$/.test(san)) return "O-O-O";
        if (/^[oO0]-?[oO0]$/.test(san)) return "O-O";
        // Uppercase piece letters for non-castling moves
        return san.replace(/^([kqbnr])/i, (_, match) => match.toUpperCase());
    }

    const [pos] = positionFromFen(fen);
    if (!pos) {
        return null;
    }
    const move = parseSanOrUci(pos, san);
    if (move) {
        return move;
    }
    const newSan = cleanSan(san);
    const newMove = parseSanOrUci(pos, newSan);
    if (newMove) {
        return newMove;
    }
    return null;
}

export async function getOpening(root: TreeNode, position: number[]): Promise<string> {
    const fens: string[] = [root.fen];
    let currentNode = root;

    for (const index of position) {
        if (!currentNode.children || index >= currentNode.children.length) {
            break;
        }
        currentNode = currentNode.children[index];
        fens.push(currentNode.fen);
    }

    const res = await commands.getOpeningFromFens(fens);
    if (res.status !== "error") {
        return res.data;
    }

    return "";
}

export function innerParsePGN(
    tokens: Token[],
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
                if (isPawns(comment.evaluation)) {
                    root.score = {
                        value: {
                            type: "cp",
                            value: comment.evaluation.pawns * 100,
                        },
                        wdl: null,
                    };
                } else {
                    root.score = {
                        value: {
                            type: "mate",
                            value: comment.evaluation.mate,
                        },
                        wdl: null,
                    };
                }
            }

            if (comment.shapes.length > 0) {
                const shapes: DrawShape[] = comment.shapes.map((shape) => ({
                    orig: makeSquare(shape.from),
                    dest: shape.from === shape.to ? undefined : makeSquare(shape.to),
                    brush: shape.color,
                }));
                root.shapes.push(...shapes);
            }

            if (comment.clock !== undefined) {
                root.clock = comment.clock;
            }

            if (comment.emt !== undefined) root.elapsedTime = comment.emt;
            // Preserve unrecognised directives and every comment on this node.
            root.comment = [root.comment, comment.text].filter(Boolean).join("\n");
        } else if (token.type === "ParenOpen") {
            const variation = [];
            let subvariations = 0;
            i++;
            while (i < tokens.length && (subvariations > 0 || tokens[i].type !== "ParenClose")) {
                if (tokens[i].type === "ParenOpen") {
                    subvariations++;
                } else if (tokens[i].type === "ParenClose") {
                    subvariations--;
                }
                variation.push(tokens[i]);
                i++;
            }
            const newTree = innerParsePGN(variation, prevNode.fen, root.halfMoves - 1);
            if (newTree.root.children.length > 0) {
                const first = newTree.root.children[0];
                first.startingComments = variation
                    .slice(
                        0,
                        variation.findIndex((token) => token.type === "San"),
                    )
                    .filter(
                        (token): token is Extract<Token, { type: "Comment" }> =>
                            token.type === "Comment",
                    )
                    .map((token) => token.value);
                prevNode.children.push(first);
            }
        } else if (token.type === "ParenClose") {
        } else if (token.type === "Nag") {
            const annotation = NAG_INFO.get(token.value);
            if (annotation) root.annotations.push(annotation);
            else (root.unknownNags ??= []).push(Number(token.value.slice(1)));
            root.annotations.sort((a, b) => {
                return ANNOTATION_INFO[a].nag - ANNOTATION_INFO[b].nag;
            });
        } else if (token.type === "San") {
            const [pos, error] = positionFromFen(root.fen);
            if (error) {
                continue;
            }
            let move = parseSan(pos, token.value);
            if (!move) {
                move = parseUci(token.value);
                if (!move) {
                    continue;
                }
            }
            const san = makeSan(pos, move);
            pos.play(move);

            const newTree = createNode({
                fen: makeFen(pos.toSetup()),
                move,
                san,
                halfMoves: root.halfMoves + 1,
            });
            root.children.push(newTree);

            prevNode = root;
            root = newTree;
        } else if (token.type === "Outcome") {
            break;
        }
    }
    return tree;
}

export async function parsePGN(pgn: string, initialFen?: string): Promise<TreeState> {
    const tokens = unwrap(await commands.lexPgn(pgn));

    const headers = getPgnHeaders(tokens);
    const fen = initialFen?.trim() || headers.fen.trim();

    const tree = innerParsePGN(tokens, fen);
    tree.headers = headers;
    tree.position = headers.start ?? [];
    return tree;
}

/**
 * Normalizes a PGN rating tag to the app's "unrated" sentinel `0`.
 */
function parseRatingTag(value: string | undefined): number | undefined {
    if (value === undefined) return undefined;
    const trimmed = value.trim();
    const match = /^\+?(\d+)$/.exec(trimmed);
    if (!match) return 0;
    const rating = Number.parseInt(match[1], 10);
    return rating > 0 && rating <= MAX_RATING ? rating : 0;
}

function getPgnHeaders(tokens: Token[]): GameHeaders {
    const headersN = new Map<string, string>();

    for (const token of tokens) {
        if (token.type === "Header") {
            const { tag, value } = token.value;
            headersN.set(tag, value);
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

    const isValidOutcome = (value: string): value is Outcome => {
        return ["*", "1-0", "0-1", "1/2-1/2"].includes(value);
    };

    const isValidOrientation = (value: string): value is "white" | "black" => {
        return ["white", "black"].includes(value);
    };

    const headers: GameHeaders = {
        id: 0,
        fen: FEN ?? INITIAL_FEN,
        result: isValidOutcome(Result) ? Result : "*",
        black: Black ?? "?",
        white: White ?? "?",
        round: Round ?? "?",
        black_elo: parseRatingTag(BlackElo),
        white_elo: parseRatingTag(WhiteElo),
        date: normalizePgnDate(Date) ?? "",
        time: UTCTime,
        site: Site ?? "",
        event: Event ?? "",
        start: JSON.parse(Start ?? "[]"),
        orientation: isValidOrientation(Orientation) ? Orientation : "white",
        time_control: TimeControl,
        variant: Variant,
        other: other,
    };
    return headers;
}

type ColorMap<T> = {
    [key in Color]: T;
};

export function getGameStats(root: TreeNode) {
    const whiteAnnotations = {
        "??": 0,
        "?": 0,
        "?!": 0,
        "!!": 0,
        "!": 0,
        "!?": 0,
    };

    const blackAnnotations = {
        "??": 0,
        "?": 0,
        "?!": 0,
        "!!": 0,
        "!": 0,
        "!?": 0,
    };

    let totalMoves = 0;
    let evaluatedMoves = 0;
    const initial = root.score ?? (root.fen === INITIAL_FEN ? INITIAL_SCORE : null);
    let prevScore = initial && resolveMateScore(initial.value, root.fen);
    const cplosses: ColorMap<number[]> = {
        white: [],
        black: [],
    };
    const accuracies: ColorMap<number[]> = {
        white: [],
        black: [],
    };
    let node = root;
    while (node.children.length > 0) {
        node = node.children[0];
        for (const annotation of node.annotations) {
            if (isBasicAnnotation(annotation)) {
                if (node.halfMoves % 2 === 1) {
                    whiteAnnotations[annotation]++;
                } else {
                    blackAnnotations[annotation]++;
                }
            }
        }
        const color = node.halfMoves % 2 === 1 ? "white" : "black";
        totalMoves++;
        const score = node.score && resolveMateScore(node.score.value, node.fen);
        if (score) evaluatedMoves++;
        if (score && prevScore) {
            cplosses[color].push(getCPLoss(prevScore, score, color));
            accuracies[color].push(getAccuracy(prevScore, score, color));
        }
        prevScore = score;
    }
    const whiteCPL = mean(cplosses.white);
    const blackCPL = mean(cplosses.black);
    const whiteAccuracy = harmonicMean(accuracies.white);
    const blackAccuracy = harmonicMean(accuracies.black);

    return {
        totalMoves,
        evaluatedMoves,
        whiteCPL,
        blackCPL,
        whiteAccuracy,
        blackAccuracy,
        whiteAnnotations,
        blackAnnotations,
    };
}

export type PiecesCount = {
    p: number;
    n: number;
    b: number;
    r: number;
    q: number;
};

export function getMaterialDiff(fen: string) {
    const res = parseFen(fen);
    if (res.isErr) {
        return null;
    }
    const board = res.unwrap().board;
    const { white, black } = board;

    const startingCounts = { p: 8, n: 2, b: 2, r: 2, q: 1 };
    const roles: { key: keyof PiecesCount; role: Role }[] = [
        { key: "p", role: "pawn" },
        { key: "n", role: "knight" },
        { key: "b", role: "bishop" },
        { key: "r", role: "rook" },
        { key: "q", role: "queen" },
    ];

    const pieces: PiecesCount = { p: 0, n: 0, b: 0, r: 0, q: 0 };
    const whiteCaptured: PiecesCount = { p: 0, n: 0, b: 0, r: 0, q: 0 };
    const blackCaptured: PiecesCount = { p: 0, n: 0, b: 0, r: 0, q: 0 };

    for (const { key, role } of roles) {
        const whiteCount = white.intersect(board[role]).size();
        const blackCount = black.intersect(board[role]).size();
        pieces[key] = whiteCount - blackCount;
        whiteCaptured[key] = Math.max(0, startingCounts[key] - blackCount);
        blackCaptured[key] = Math.max(0, startingCounts[key] - whiteCount);
    }

    const diff = pieces.p * 1 + pieces.n * 3 + pieces.b * 3 + pieces.r * 5 + pieces.q * 9;

    return { pieces, whiteCaptured, blackCaptured, diff };
}

export function stripClock(fen: string): string {
    return fen.split(" ").slice(0, -2).join(" ");
}

export function hasMorePriority(position1: number[], position2: number[]): boolean {
    if (isPrefix(position1, position2)) {
        return true;
    }

    // remove common beggining of the arrays
    let i = 0;
    while (i < position1.length && i < position2.length && position1[i] === position2[i]) {
        i++;
    }

    return position1[i] < position2[i];
}

export function makeLan(node: Pick<TreeNode, "move" | "san">): string {
    const { move, san } = node;
    if (!move || !san) return san ?? "";
    if (san.startsWith("O-O")) return san; // castling notation is the same in LAN

    if (!("from" in move)) return san; // drops (variants) — fall back

    const from = makeSquare(move.from);
    const to = makeSquare(move.to);
    const isCapture = san.includes("x");
    const pieceLetter = san.match(/^[NBRQK]/)?.[0] ?? "";
    const promotion = move.promotion ? `=${roleToChar(move.promotion).toUpperCase()}` : "";
    const suffix = san.endsWith("#") ? "#" : san.endsWith("+") ? "+" : "";

    return `${pieceLetter}${from}${isCapture ? "x" : "-"}${to}${promotion}${suffix}`;
}
