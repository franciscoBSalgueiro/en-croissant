import type { Annotation } from "./types";

export const NAG_INFO = new Map<string, Annotation>([
    ["$1", "!"],
    ["$2", "?"],
    ["$3", "!!"],
    ["$4", "??"],
    ["$5", "!?"],
    ["$6", "?!"],
    ["$7", "□"],
    ["$9", "⊗"],
    ["$10", "="],
    ["$13", "∞"],
    ["$14", "⩲"],
    ["$15", "⩱"],
    ["$16", "±"],
    ["$17", "∓"],
    ["$18", "+-"],
    ["$19", "-+"],
    ["$22", "⨀"],
    ["$23", "⨀"],
    ["$32", "↑↑"],
    ["$33", "↑↑"],
    ["$36", "↑"],
    ["$37", "↑"],
    ["$40", "→"],
    ["$41", "→"],
    ["$44", "=∞"],
    ["$45", "=∞"],
    ["$132", "⇆"],
    ["$133", "⇆"],
    ["$138", "⊕"],
    ["$139", "⊕"],
    ["$140", "∆"],
    ["$146", "N"],
]);

export const ANNOTATION_NAGS: Record<Annotation, number> = {
    "": 0,
    "!!": 3,
    "!": 1,
    "!?": 5,
    "?!": 6,
    "?": 2,
    "??": 4,
    "+-": 18,
    "±": 16,
    "⩲": 14,
    "=": 10,
    "∞": 13,
    "⩱": 15,
    "∓": 17,
    "-+": 19,
    N: 146,
    "↑↑": 32,
    "↑": 36,
    "→": 40,
    "⇆": 132,
    "=∞": 44,
    "⊕": 138,
    "∆": 140,
    "□": 7,
    "⨀": 22,
    "⊗": 9,
};

export const ANNOTATION_GROUPS: Partial<Record<Annotation, "basic" | "advantage">> = {
    "!!": "basic",
    "!": "basic",
    "!?": "basic",
    "?!": "basic",
    "?": "basic",
    "??": "basic",
    "+-": "advantage",
    "±": "advantage",
    "⩲": "advantage",
    "=": "advantage",
    "∞": "advantage",
    "⩱": "advantage",
    "∓": "advantage",
    "-+": "advantage",
};

export function isBasicAnnotation(
    annotation: string,
): annotation is "!" | "!!" | "?" | "??" | "!?" | "?!" {
    return ["!", "!!", "?", "??", "!?", "?!"].includes(annotation);
}

const pieceChars = { K: "♔", Q: "♕", R: "♖", B: "♗", N: "♘" };

export function addPieceSymbol(move: string): string {
    const pieceChar = pieceChars[move[0] as keyof typeof pieceChars];
    return pieceChar === undefined ? move : pieceChar + move.slice(1);
}
