import { parseSan } from "chessops/san";
import { positionFromFen } from "./chessops";
import { getNodeAtPath, type TreeNode, treeIteratorMainLine } from "./treeReducer";

/** Custom URL scheme for move references in AI output. */
export const CHESSMOVE_SCHEME = "chessmove://";

/**
 * SAN with check/mate suffixes removed and castling normalized (0-0 → O-O)
 * so tokens can be compared and parsed regardless of notation flavour.
 */
export function normalizeSan(san: string): string {
    const s = san.trim().replace(/[+#]+$/, "");
    if (s === "0-0") return "O-O";
    if (s === "0-0-0") return "O-O-O";
    return s;
}

export interface MoveToken {
    /** Offset of the token in the source text. */
    index: number;
    /** Offset just past the token in the source text. */
    end: number;
    moveNumber: number;
    isBlack: boolean;
    /** Normalized SAN (no check/mate suffix, letter-O castling). */
    san: string;
}

// Numbered move references: "5.f4", "5. f4", "5...Qf6", "12.Nb5+", "1.O-O", "1...0-0", ...
// Bare SAN without a move number is deliberately not matched (ambiguous).
const MOVE_TOKEN_RE =
    /(?<![\w.])(\d{1,3})(\.\.\.|\.)\s*(O-O-O|O-O|0-0-0|0-0|[KQRBN](?:[a-h][1-8]|[a-h]|[1-8])?(?:x[a-h][1-8]|[a-h][1-8])|(?:[a-h]x)?[a-h][1-8](?:=[QRNB])?)([+#]{1,2})?(?![\w=+#-])/g;

/** Numbered move references found in a piece of AI output. */
export function findMoveTokens(text: string): MoveToken[] {
    const tokens: MoveToken[] = [];
    const re = new RegExp(MOVE_TOKEN_RE.source, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
        tokens.push({
            index: m.index,
            end: re.lastIndex,
            moveNumber: Number.parseInt(m[1], 10),
            isBlack: m[2] === "...",
            san: normalizeSan(m[3]),
        });
    }
    return tokens;
}

export interface ChessMoveHref {
    moveNumber: number;
    isBlack: boolean;
    san: string;
}

const HREF_RE = new RegExp(`^${CHESSMOVE_SCHEME}(\\d{1,3})(\\.\\.\\.|\\.)(.+)$`);

/** Parses a `chessmove://` link produced by {@link createMoveLinkPlugin}. */
export function parseChessMoveHref(href: string): ChessMoveHref | null {
    const m = HREF_RE.exec(href);
    if (!m) return null;
    return {
        moveNumber: Number.parseInt(m[1], 10),
        isBlack: m[2] === "...",
        san: m[3],
    };
}

/**
 * Path to the mainline node that is the given side's Nth move with the given
 * SAN (check/mate suffixes ignored), or null when no mainline node matches.
 */
export function findMoveInMainLine(
    root: TreeNode,
    san: string,
    moveNumber: number,
    isBlack: boolean,
): number[] | null {
    const target = normalizeSan(san);
    for (const { position, node } of treeIteratorMainLine(root)) {
        if (!node.san) continue;
        if (Math.ceil(node.halfMoves / 2) !== moveNumber) continue;
        if ((node.halfMoves % 2 === 0) !== isBlack) continue;
        if (normalizeSan(node.san) === target) return position;
    }
    return null;
}

/**
 * Path of the unique mainline node with the given SAN, ignoring the move
 * number (resilience to the model miscounting). Null when the SAN is absent
 * from the mainline or occurs more than once.
 */
export function findAnyMoveInMainLine(root: TreeNode, san: string): number[] | null {
    const target = normalizeSan(san);
    let found: number[] | null = null;
    for (const { position, node } of treeIteratorMainLine(root)) {
        if (!node.san || normalizeSan(node.san) !== target) continue;
        if (found) return null;
        found = position;
    }
    return found;
}

export interface QuestionMoveFen {
    /** Canonical reference to the move, e.g. "16...e4". */
    ref: string;
    /** SAN of the move as played on the mainline. */
    san: string;
    /** FEN of the position before the move (the side that played it is to move). */
    beforeFen: string;
    /** FEN of the position after the move. */
    afterFen: string;
    /** Path of the mainline node that played the move. */
    path: number[];
}

/**
 * For every move the player's chat question references by number ("why was
 * 16...e4 bad?"), the authoritative FENs of the position before and after
 * that move. The chat prompt uses them so the model can analyse the exact
 * position instead of replaying the game from the move list. References that
 * don't match a unique mainline move are skipped.
 */
export function questionMoveFens(root: TreeNode, question: string): QuestionMoveFen[] {
    const results: QuestionMoveFen[] = [];
    const seen = new Set<string>();

    for (const token of findMoveTokens(question)) {
        const ref = `${token.moveNumber}${token.isBlack ? "..." : "."}${token.san}`;
        if (seen.has(ref)) continue;
        seen.add(ref);

        const path =
            findMoveInMainLine(root, token.san, token.moveNumber, token.isBlack) ??
            findAnyMoveInMainLine(root, token.san);
        if (!path) continue;

        const after = getNodeAtPath(root, path);
        const before = getNodeAtPath(root, path.slice(0, -1));
        results.push({
            ref,
            san: after.san ?? token.san,
            beforeFen: before.fen,
            afterFen: after.fen,
            path,
        });
    }

    return results;
}

type MdastNode = {
    type: string;
    children?: MdastNode[];
    value?: string;
    url?: string;
    title?: string | null;
};

/**
 * Remark plugin that turns validated numbered move references ("22.Nb5",
 * "5...Qf6") in AI output into `chessmove://` links. A token is only linked
 * when the move is legal from the mainline position where that number's move
 * of that colour is played, which keeps hallucinated references plain text.
 */
export function createMoveLinkPlugin(root: TreeNode): () => (tree: unknown) => void {
    // FEN of the mainline position from which the Nth move of each side is
    // (or would next be) played
    const prePositionFen = new Map<string, string>();
    for (const { node } of treeIteratorMainLine(root)) {
        const moveNumber = Math.ceil((node.halfMoves + 1) / 2);
        const isBlack = node.halfMoves % 2 === 1;
        prePositionFen.set(`${moveNumber}:${isBlack ? "b" : "w"}`, node.fen);
    }

    const isValid = (moveNumber: number, isBlack: boolean, san: string): boolean => {
        const fen = prePositionFen.get(`${moveNumber}:${isBlack ? "b" : "w"}`);
        if (!fen) return false;
        const [pos, error] = positionFromFen(fen);
        if (!pos || error) return false;
        return parseSan(pos, san) !== undefined;
    };

    const visit = (node: MdastNode, parent: MdastNode | null): void => {
        // Never rewrite inside markdown links: their URL is not a move reference
        if (node.type === "link") return;
        if (node.type === "text" && typeof node.value === "string" && parent) {
            replaceMoveTokens(node, parent, isValid);
            return;
        }
        if (Array.isArray(node.children)) {
            for (const child of [...node.children]) {
                if (child && typeof child === "object") visit(child, node);
            }
        }
    };

    return () => (tree: unknown) => {
        visit(tree as MdastNode, null);
    };
}

function replaceMoveTokens(
    node: MdastNode,
    parent: MdastNode,
    isValid: (moveNumber: number, isBlack: boolean, san: string) => boolean,
): void {
    const value = node.value!;
    const tokens = findMoveTokens(value).filter((t) => isValid(t.moveNumber, t.isBlack, t.san));
    if (tokens.length === 0) return;

    const segments: MdastNode[] = [];
    let cursor = 0;
    for (const token of tokens) {
        if (token.index > cursor) {
            segments.push({ type: "text", value: value.slice(cursor, token.index) });
        }
        segments.push({
            type: "link",
            url: `${CHESSMOVE_SCHEME}${token.moveNumber}${token.isBlack ? "..." : "."}${token.san}`,
            title: null,
            children: [{ type: "text", value: value.slice(token.index, token.end) }],
        });
        cursor = token.end;
    }
    if (cursor < value.length) {
        segments.push({ type: "text", value: value.slice(cursor) });
    }

    const index = parent.children!.indexOf(node);
    if (index === -1) return;
    parent.children!.splice(index, 1, ...segments);
}
