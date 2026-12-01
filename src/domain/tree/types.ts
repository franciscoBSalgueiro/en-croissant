import type { Move } from "chessops";

export type Annotation =
    | ""
    | "!"
    | "!!"
    | "?"
    | "??"
    | "!?"
    | "?!"
    | "+-"
    | "±"
    | "⩲"
    | "="
    | "∞"
    | "⩱"
    | "∓"
    | "-+"
    | "N"
    | "↑↑"
    | "↑"
    | "→"
    | "⇆"
    | "=∞"
    | "⊕"
    | "∆"
    | "□"
    | "⨀"
    | "⊗";

export type Outcome = "1-0" | "0-1" | "1/2-1/2" | "*";

export type ScoreValue =
    | { type: "cp"; value: number }
    | { type: "mate"; value: number }
    | { type: "dtz"; value: number };

export type Score = {
    value: ScoreValue;
    wdl: [number, number, number] | null;
};

/** Structural portion of engine output consumed by tree analysis transitions. */
export type AnalysisMove = {
    nodes: number;
    depth: number;
    multipv: number;
    score: Score;
    nps: number;
    uciMoves: string[];
    sanMoves: string[];
};

type BoardFile = "a" | "b" | "c" | "d" | "e" | "f" | "g" | "h";
type BoardRank = "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8";

/** Includes Chessground's legacy sentinel square used by persisted shapes. */
export type BoardKey = "a0" | `${BoardFile}${BoardRank}`;

export interface BoardShape {
    orig: BoardKey;
    dest?: BoardKey;
    brush?: string;
    modifiers?: {
        lineWidth?: number;
        hilite?: string;
    };
    piece?: {
        role: "pawn" | "knight" | "bishop" | "rook" | "queen" | "king";
        color: "white" | "black";
        scale?: number;
    };
    customSvg?: {
        html: string;
        center?: "orig" | "dest" | "label";
    };
    label?: {
        text: string;
        fill?: string;
    };
    below?: boolean;
}

export interface TreeState {
    root: TreeNode;
    headers: GameHeaders;
    position: number[];
    dirty: boolean;
    report: ReportState;
}

export interface TreeNode {
    fen: string;
    move: Move | null;
    san: string | null;
    children: TreeNode[];
    score: Score | null;
    depth: number | null;
    halfMoves: number;
    shapes: BoardShape[];
    annotations: Annotation[];
    comment: string;
    clock?: number;
    elapsedTime?: number;
    unknownNags?: number[];
    // Raw PGN comments before the first move of this variation.
    startingComments?: string[];
}

export type GameHeaders = {
    id: number;
    fen: string;
    event: string;
    site: string;
    date?: string | null;
    time?: string | null;
    round?: string | null;
    white: string;
    white_elo?: number | null;
    black: string;
    black_elo?: number | null;
    result: Outcome;
    time_control?: string | null;
    white_time_control?: string | null;
    black_time_control?: string | null;
    eco?: string | null;
    variant?: string | null;
    other?: Partial<Record<string, string>> | null;
    // Repertoire headers
    start?: number[];
    orientation?: "white" | "black";
};

export type ReportState = {
    inProgress: boolean;
};
