import pgn from "./fixtures/terminal-mate-zero.pgn?raw";
import { INITIAL_FEN } from "chessops/fen";
import { getChartEvaluation } from "@/components/common/evalChartScore";
import { resolveMateScore } from "../score";
import { parsePgn } from "chessops/pgn";
import { expect, test } from "vitest";
import type { Token } from "@/bindings";
import { getGameStats, getPGN, innerParsePGN } from "../chess";
import { positionFromFen } from "../chessops";
import { treeIteratorMainLine } from "../treeReducer";

// Exercise the frontend PGN importer without requiring Tauri's lexer process.
function importMainline(pgn: string) {
    const game = parsePgn(pgn)[0];
    const tokens: Token[] = [];
    for (const comment of game.comments ?? []) tokens.push({ type: "Comment", value: comment });
    for (const move of game.moves.mainline()) {
        tokens.push({ type: "San", value: move.san });
        for (const comment of move.comments ?? []) tokens.push({ type: "Comment", value: comment });
    }
    return innerParsePGN(tokens, game.headers.get("FEN"));
}

test("the reported game credits checkmate without rewriting its saved evaluations", () => {
    const { root } = importMainline(pgn);
    const nodes = [...treeIteratorMainLine(root)].map(({ node }) => node);
    const last = nodes.at(-1)!;
    expect(nodes).toHaveLength(100);
    expect(last.san).toBe("Re4#");
    expect(positionFromFen(last.fen)[0]?.isCheckmate()).toBe(true);
    const before = JSON.stringify(root);
    const stats = getGameStats(root);
    expect(stats.whiteAccuracy).toBeCloseTo(90.2191343175, 6);
    expect(stats.blackAccuracy).toBeCloseTo(85.7818537224, 6);
    expect(stats.whiteCPL).toBeCloseTo(31.54, 6);
    expect(stats.blackCPL).toBeCloseTo(50.1224489796, 6);
    expect(JSON.stringify(root)).toBe(before);
    expect(
        getPGN(root, {
            headers: null,
            glyphs: true,
            comments: true,
            variations: true,
            extraMarkups: true,
        }),
    ).toContain("[%eval #0]");
});

test.each([
    ["white", "7k/5Q2/6K1/8/8/8/8/8 w - - 0 1", "Qg7#", 1],
    ["black", "8/8/8/8/8/6k1/5q2/7K b - - 0 1", "Qg2#", -1],
] as const)("mate zero gives %s's mating move full credit", (color, fen, san, sign) => {
    const { root } = innerParsePGN(
        [
            { type: "Comment", value: `[%eval #${sign}]` },
            { type: "San", value: san },
            { type: "Comment", value: "[%eval #0]" },
        ],
        fen,
    );
    expect(positionFromFen(root.children[0].fen)[0]?.isCheckmate()).toBe(true);
    const stats = getGameStats(root);
    expect(color === "white" ? stats.whiteAccuracy : stats.blackAccuracy).toBe(100);
    expect(color === "white" ? stats.whiteCPL : stats.blackCPL).toBe(0);
});

test.each([
    ["7k/6Q1/6K1/8/8/8/8/8 b - - 1 1", 1],
    ["8/8/8/8/8/6k1/6q1/7K w - - 1 2", -1],
] as const)("the graph ends on the winning side for %s", (fen, winner) => {
    const score = { value: { type: "mate" as const, value: 0 }, wdl: null };
    expect(getChartEvaluation({ score, fen, children: [] })).toBe(winner);
    expect(getChartEvaluation({ score: null, fen, children: [] })).toBe(winner);
    expect(score.value.value).toBe(0);
});

test("mate zero is resolved only for an actual checkmate", () => {
    const zero = { type: "mate" as const, value: 0 };
    for (const fen of [INITIAL_FEN, "invalid", "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1"]) {
        expect(resolveMateScore(zero, fen)).toBe(zero);
        expect(
            getChartEvaluation({ score: { value: zero, wdl: null }, fen, children: [] }),
        ).toBeUndefined();
    }
    expect(
        getChartEvaluation({ score: null, fen: "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1", children: [] }),
    ).toBe(0);
});

test("ordinary scores and nonzero mate distances are unchanged", () => {
    for (const score of [
        { type: "cp", value: 0 },
        { type: "cp", value: 180 },
        { type: "mate", value: 3 },
        { type: "mate", value: -4 },
    ] as const) {
        expect(resolveMateScore(score, INITIAL_FEN)).toBe(score);
    }
    expect(
        getChartEvaluation({
            score: { value: { type: "cp", value: 0 }, wdl: null },
            fen: INITIAL_FEN,
            children: [],
        }),
    ).toBe(0);
});
