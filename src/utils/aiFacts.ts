import { type Color, type Role, makeSquare, roleToChar } from "chessops";
import {
    commands,
    events,
    type BestMoves,
    type EngineOptions,
    type GoMode,
    type ScoreValue,
} from "@/bindings";
import { normalizeSan } from "./aiMoves";
import { positionFromFen } from "./chessops";
import { formatScore, getAnnotation, getWinChance, normalizeScore } from "./score";
import { unwrap } from "./unwrap";

/** Maximum number of moves referenced in one question that get engine lines. */
export const MAX_REFERENCED_MOVES = 3;

/** Alternatives within this win-% gap are presented as "about as good". */
const ALT_WIN_GAP = 5;
/** Gap to the second-best move at which a position is "essentially one move". */
const ONLY_MOVE_GAP = 15;
/** Throwaway search that feeds the chat facts: short enough to not make the player wait. */
const FACTS_GO_MS = 200;
const FACTS_GO: GoMode = { t: "Time", c: FACTS_GO_MS };
const FACTS_MULTIPV = 3;
/** Give up on a search the engine does not finish in time. */
const SEARCH_TIMEOUT_MS = 10_000;

/** Minimal view of a loaded local engine (all the search needs). */
type LocalEngineLike = {
    type: "local";
    id: string;
    path: string;
    loaded?: boolean | null;
};

/** Any engine entry of the settings list, structural so the app's Engine type fits. */
type EngineLike = LocalEngineLike | { type: "chessdb" | "lichess" };

/** A move referenced in the question, with the FENs and scores around it. */
export interface ChatFactMove {
    /** Canonical reference, e.g. "16...e4". */
    ref: string;
    /** SAN of the move as played on the mainline. */
    san: string;
    /** FEN of the position before the move (the mover is to move). */
    beforeFen: string;
    /** FEN of the position after the move. */
    afterFen: string;
    /** Engine score of the pre-move position from a report, if any. */
    beforeScore: ScoreValue | null;
    /** Engine score of the post-move position from a report, if any. */
    afterScore: ScoreValue | null;
}

/** Pre-rendered context passed to the chat system prompt. */
export interface ChatFacts {
    /** True when the throwaway engine searches produced lines to quote. */
    engineAvailable: boolean;
    /** Rendered block about the position the player is viewing (null when nothing to add). */
    current: string | null;
    /** Rendered block for each referenced move (at most MAX_REFERENCED_MOVES). */
    moves: string[];
}

const ROLE_NAMES: Record<Role, string> = {
    pawn: "pawn",
    knight: "knight",
    bishop: "bishop",
    rook: "rook",
    queen: "queen",
    king: "king",
};

/**
 * A human-readable board decoded from a FEN: a piece list and a labelled 8x8
 * diagram. Small models parse raw FENs spatially unreliably, so the prompt
 * hands them the position in words and a diagram instead of the FEN.
 */
export function decodedBoard(fen: string): string | null {
    const [pos, error] = positionFromFen(fen);
    if (!pos || error) return null;

    const listFor = (color: Color): string => {
        const items: string[] = [];
        for (let square = 0; square < 64; square++) {
            const piece = pos.board.get(square);
            if (piece?.color === color) {
                items.push(`${ROLE_NAMES[piece.role]} ${makeSquare(square)}`);
            }
        }
        return items.length > 0 ? items.join(", ") : "(none)";
    };

    const rows: string[] = [];
    for (let rank = 8; rank >= 1; rank--) {
        const cells: string[] = [];
        for (let file = 0; file < 8; file++) {
            const piece = pos.board.get((rank - 1) * 8 + file);
            if (!piece) {
                cells.push("·");
            } else {
                const name = roleToChar(piece.role);
                cells.push(piece.color === "white" ? name.toUpperCase() : name);
            }
        }
        rows.push(`${rank} | ${cells.join(" ")}`);
    }

    return [
        `${pos.turn === "white" ? "White" : "Black"} to move.`,
        `White: ${listFor("white")}`,
        `Black: ${listFor("black")}`,
        "Board diagram (rank 8 at top, White pieces UPPERCASE):",
        ...rows,
        "    +----------------",
        "      a b c d e f g h",
    ].join("\n");
}

const PIECE_VALUES: Record<Role, number> = {
    pawn: 1,
    knight: 3,
    bishop: 3,
    rook: 5,
    queen: 9,
    king: 0,
};

function materialOf(fen: string): { white: number; black: number } | null {
    const [pos, error] = positionFromFen(fen);
    if (!pos || error) return null;
    const out = { white: 0, black: 0 };
    for (let square = 0; square < 64; square++) {
        const piece = pos.board.get(square);
        if (piece) out[piece.color] += PIECE_VALUES[piece.role];
    }
    return out;
}

/**
 * Net material change (pawn points) for the mover between two FENs — the
 * change in the material balance, so a pawn capture reads +1 and a trade 0.
 */
export function materialDelta(beforeFen: string, afterFen: string, mover: Color): number {
    const before = materialOf(beforeFen);
    const after = materialOf(afterFen);
    if (!before || !after) return 0;
    const other: Color = mover === "white" ? "black" : "white";
    return after[mover] - before[mover] - (after[other] - before[other]);
}

/** How the game ends in a terminal position, or null when it is still going. */
export function gameOverNote(fen: string): string | null {
    const [pos, error] = positionFromFen(fen);
    if (!pos || error || !pos.isEnd()) return null;
    if (pos.isCheckmate()) return "checkmate";
    const hasMove = Array.from(pos.allDests().values()).some((dests) => dests.size() > 0);
    if (!hasMove) return "stalemate";
    return "a draw";
}

/**
 * Pre-computed verdict for a position as engine bullets: best move, its eval,
 * the principal line, and the alternatives that are about as strong. The
 * model gets the analysis as facts instead of being asked to recompute it.
 */
export function renderPositionFacts(fen: string, best: BestMoves[]): string | null {
    if (best.length === 0) return null;
    const top = best[0];
    const mover: Color = fen.split(" ")[1] === "b" ? "black" : "white";
    const winOf = (score: ScoreValue): number => {
        const white = getWinChance(normalizeScore(score, "white"));
        return mover === "white" ? white : 100 - white;
    };
    const topWin = winOf(top.score.value);

    const lines: string[] = [
        `- Best move: ${top.sanMoves[0]} (eval ${formatScore(top.score.value)}); principal line: ${top.sanMoves.slice(0, 9).join(" ")}.`,
    ];

    const alts = best
        .slice(1)
        .filter((m) => Math.abs(topWin - winOf(m.score.value)) <= ALT_WIN_GAP)
        .map((m) => `${m.sanMoves[0]} (eval ${formatScore(m.score.value)})`);

    if (alts.length > 0) {
        lines.push(
            `- Other moves about as good (within ${ALT_WIN_GAP} win-% points): ${alts.join("; ")}. Treat these as equally valid; recommend the simplest and most natural.`,
        );
    } else if (best.length > 1) {
        const second = best[1];
        const gap = topWin - winOf(second.score.value);
        if (gap >= ONLY_MOVE_GAP) {
            lines.push(
                `- This is essentially the ONLY good move: the next-best, ${second.sanMoves[0]}, is far worse (win ${Math.round(winOf(second.score.value))}% vs ${Math.round(topWin)}%).`,
            );
        } else if (gap >= ALT_WIN_GAP) {
            lines.push(
                `- The best move is clearly best here: the next-best, ${second.sanMoves[0]} (win ${Math.round(winOf(second.score.value))}%), is meaningfully weaker.`,
            );
        }
    }

    return lines.join("\n");
}

export interface MoveFactsInput {
    ref: string;
    san: string;
    beforeFen: string;
    afterFen: string;
    beforeScore: ScoreValue | null;
    afterScore: ScoreValue | null;
    bestBefore: BestMoves[] | null;
    bestAfter: BestMoves[] | null;
}

const CLASSIFICATION_TEXT: Record<string, string> = {
    "??": "a blunder",
    "?": "a mistake",
    "?!": "dubious",
    "!?": "interesting",
    "!": "a good move",
    "!!": "brilliant",
};

/**
 * Pre-computed verdict for one move as engine bullets: how the engine
 * classifies it (same rules as the app's own annotations), the win-chance
 * swing, what the engine preferred instead, the best reply after it, and
 * whether the eval change is material or positional.
 */
export function renderMoveFacts(move: MoveFactsInput): string | null {
    const scoreBefore = move.beforeScore ?? move.bestBefore?.[0]?.score.value ?? null;
    const scoreAfter = move.afterScore ?? move.bestAfter?.[0]?.score.value ?? null;
    if (!scoreBefore || !scoreAfter) return null;

    const mover: Color = move.beforeFen.split(" ")[1] === "b" ? "black" : "white";
    const moverName = mover === "white" ? "White" : "Black";

    const winOf = (score: ScoreValue): number => getWinChance(normalizeScore(score, mover));
    const winBefore = winOf(scoreBefore);
    const winAfter = winOf(scoreAfter);
    const swing = winBefore - winAfter;

    const annotation = getAnnotation(
        null,
        scoreBefore,
        scoreAfter,
        mover,
        move.bestBefore ?? [],
        false,
        normalizeSan(move.san),
    );
    const label =
        CLASSIFICATION_TEXT[annotation] ?? "a solid move (about as good as the alternatives)";
    const points = Math.round(Math.abs(swing));
    const lines: string[] = [
        `- ${move.ref} is classified ${label}: ${moverName}'s win chance goes from ${Math.round(winBefore)}% to ${Math.round(winAfter)}% (${swing >= 0 ? "a drop" : "a gain"} of ${points} point${points === 1 ? "" : "s"}).`,
    ];

    const topBefore = move.bestBefore?.[0];
    if (topBefore) {
        if (normalizeSan(topBefore.sanMoves[0]) !== normalizeSan(move.san)) {
            lines.push(
                `- The engine prefers ${topBefore.sanMoves[0]} instead (eval ${formatScore(topBefore.score.value)}).`,
            );
        } else {
            lines.push("- It is the engine's top choice here.");
        }
    }

    const topAfter = move.bestAfter?.[0];
    if (topAfter) {
        lines.push(`- Best reply after it: ${topAfter.sanMoves.slice(0, 6).join(" ")}.`);
    }

    const delta = materialDelta(move.beforeFen, move.afterFen, mover);
    if (delta === 0) {
        lines.push(
            "- Material: unchanged by this move. Any eval change is POSITIONAL (tempo, king safety, structure, activity) — do NOT describe this move as winning or losing material.",
        );
    } else {
        const n = Math.abs(delta);
        const worth =
            n <= 1
                ? "about a pawn"
                : n === 2
                  ? "about two pawns"
                  : n <= 4
                    ? "about a minor piece"
                    : n === 5
                      ? "the exchange"
                      : n <= 6
                        ? "about a rook"
                        : "a decisive amount";
        lines.push(
            `- Material: ${moverName} ${delta < 0 ? "loses" : "gains"} ${worth}. The eval change here is driven by MATERIAL.`,
        );
    }

    return lines.join("\n");
}

/**
 * Collects the facts the chat prompt needs: decoded boards plus engine
 * verdicts for the position the player is viewing and for the positions
 * around each move referenced in the question. The engine verdicts come from
 * one-off short searches (200 ms, MultiPV 3) in a throwaway engine process;
 * when no local engine is available or the searches fail, the FENs, decoded
 * boards and report scores (when a report exists) are still used.
 */
export async function collectChatFacts(
    engines: readonly EngineLike[] | null | undefined,
    tab: string,
    currentFen: string,
    currentScore: ScoreValue | null,
    moves: ChatFactMove[],
): Promise<ChatFacts> {
    const limitedMoves = moves.slice(0, MAX_REFERENCED_MOVES);
    const engine = (engines ?? []).find(
        (e): e is LocalEngineLike => e.type === "local" && e.loaded === true,
    );

    // Every position that needs lines, skipping terminal ones (the engine
    // would have nothing to play there)
    const playable = (fen: string): boolean => {
        const [pos, error] = positionFromFen(fen);
        return !!pos && !error && !pos.isEnd();
    };
    const fens: string[] = [];
    const pushFen = (fen: string): void => {
        if (playable(fen) && !fens.includes(fen)) fens.push(fen);
    };
    pushFen(currentFen);
    for (const move of limitedMoves) {
        pushFen(move.beforeFen);
        pushFen(move.afterFen);
    }

    const lines = new Map<string, BestMoves[]>();
    if (engine && fens.length > 0) {
        await runFactSearches(engine, tab, fens, lines);
    }

    const currentParts: string[] = [];
    const currentDecoded = decodedBoard(currentFen);
    if (currentDecoded) {
        currentParts.push(
            `The same position, decoded so you never have to read the FEN — trust it exactly:\n${currentDecoded}`,
        );
    }
    const currentBest = lines.get(currentFen);
    const currentPositionFacts = currentBest ? renderPositionFacts(currentFen, currentBest) : null;
    if (currentPositionFacts) {
        currentParts.push(
            `Engine analysis of the current position (${FACTS_GO_MS} ms search, MultiPV ${FACTS_MULTIPV}):\n${currentPositionFacts}`,
        );
    } else if (currentScore) {
        currentParts.push(`Engine report score for this position: ${formatScore(currentScore)}.`);
    }

    return {
        engineAvailable: lines.size > 0,
        current: currentParts.length > 0 ? currentParts.join("\n") : null,
        moves: limitedMoves.map((move) => renderMoveBlock(move, lines)),
    };
}

const indent = (text: string, pad: string): string =>
    text
        .split("\n")
        .map((line) => pad + line)
        .join("\n");

const turnName = (fen: string): string => (fen.split(" ")[1] === "b" ? "Black" : "White");

function renderMoveBlock(move: ChatFactMove, lines: Map<string, BestMoves[]>): string {
    const parts: string[] = [`Move ${move.ref}:`];
    parts.push(`- before (${turnName(move.beforeFen)} to move): ${move.beforeFen}`);
    const beforeDecoded = decodedBoard(move.beforeFen);
    if (beforeDecoded) {
        parts.push(
            indent(
                `The same position, decoded so you never have to read the FEN — trust it exactly:\n${beforeDecoded}`,
                "  ",
            ),
        );
    }
    parts.push(`- after (${turnName(move.afterFen)} to move): ${move.afterFen}`);
    const endNote = gameOverNote(move.afterFen);
    if (endNote) {
        parts.push(`  The game ends after this move (${endNote}).`);
    } else {
        const afterDecoded = decodedBoard(move.afterFen);
        if (afterDecoded) {
            parts.push(
                indent(
                    `The same position, decoded so you never have to read the FEN — trust it exactly:\n${afterDecoded}`,
                    "  ",
                ),
            );
        }
    }
    const facts = renderMoveFacts({
        ref: move.ref,
        san: move.san,
        beforeFen: move.beforeFen,
        afterFen: move.afterFen,
        beforeScore: move.beforeScore,
        afterScore: move.afterScore,
        bestBefore: lines.get(move.beforeFen) ?? null,
        bestAfter: lines.get(move.afterFen) ?? null,
    });
    if (facts) parts.push(facts);
    return parts.join("\n");
}

/**
 * Runs one short search per FEN in a throwaway engine process whose id is
 * `<engine id>-ai`, so it never touches the process the board uses for the
 * live analysis. The command resolves when the engine exits (right after
 * `bestmove`); the actual lines arrive through the best-moves-payload event.
 */
async function runFactSearches(
    engine: LocalEngineLike,
    tab: string,
    fens: string[],
    lines: Map<string, BestMoves[]>,
): Promise<void> {
    const aiEngineId = `${engine.id}-ai`;
    const optionsFor = (fen: string): EngineOptions => ({
        fen,
        moves: [],
        extraOptions: [{ name: "MultiPV", value: String(FACTS_MULTIPV) }],
    });

    const unlisten = await events.bestMovesPayload.listen(({ payload }) => {
        if (payload.engine !== aiEngineId) return;
        const prev = lines.get(payload.fen);
        if (!prev || payload.progress >= 100) {
            lines.set(payload.fen, payload.bestLines);
        }
    });
    try {
        for (const fen of fens) {
            try {
                await withTimeout(
                    commands
                        .getBestMoves(aiEngineId, engine.path, tab, FACTS_GO, optionsFor(fen))
                        .then((r) => unwrap(r)),
                    SEARCH_TIMEOUT_MS,
                );
                // The engine exits right after bestmove; the final payload
                // event is delivered asynchronously, so give it a moment
                await sleep(50);
            } catch {
                // A timed-out or failed search means the throwaway engine is
                // unusable — stop and report no (or partial) lines
                break;
            }
        }
    } finally {
        unlisten();
        // The engine normally exits by itself after bestmove; kill it in case
        // a timed-out search left it running
        void commands.killEngine(aiEngineId, tab);
    }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("engine search timed out")), ms);
        promise.then(
            (value) => {
                clearTimeout(timer);
                resolve(value);
            },
            (error) => {
                clearTimeout(timer);
                reject(error);
            },
        );
    });
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
