import { parseUci } from "chessops";
import { expect, test } from "vitest";
import { buildAnalysisPrompt, buildChatSystemPrompt, hasEngineAnalysis } from "@/utils/ai";
import { type GameHeaders, type TreeNode } from "@/utils/treeReducer";

function makeNode(
    fen: string,
    san: string | null,
    halfMoves: number,
    children: TreeNode[],
    uci?: string,
): TreeNode {
    return {
        fen,
        move: san ? (uci ? (parseUci(uci) ?? null) : null) : null,
        san,
        children,
        score: null,
        depth: null,
        halfMoves,
        shapes: [],
        annotations: [],
        comment: "",
    };
}

const root: TreeNode = makeNode(
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    null,
    0,
    [makeNode("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1", "e4", 1, [])],
);

const headers: GameHeaders = {
    id: 0,
    fen: root.fen,
    result: "1-0",
    white: "Alice",
    black: "Bob",
    white_elo: 1500,
    black_elo: 1400,
    event: "Test Tournament",
    site: "?",
    date: "2024.01.01",
    time_control: "3+2",
};

// 1.e4 e5, so a chat question asked from the initial position still has
// the whole game to answer with.
const twoMoves: TreeNode = makeNode(
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    null,
    0,
    [
        makeNode(
            "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
            "e4",
            1,
            [
                makeNode(
                    "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",
                    "e5",
                    2,
                    [],
                    "e7e5",
                ),
            ],
            "e2e4",
        ),
    ],
);

test("buildAnalysisPrompt contains the game facts and the PGN", () => {
    const prompt = buildAnalysisPrompt(root, headers, "King's Pawn Opening");

    expect(prompt).toContain("Alice vs Bob, result 1-0");
    expect(prompt).toContain("Ratings: 1500 vs 1400");
    expect(prompt).toContain("Time control: 3+2");
    expect(prompt).toContain("Opening: King's Pawn Opening");
    expect(prompt).toContain("e4");
    expect(prompt).toContain('<untrusted_data label="game">');
});

test("buildAnalysisPrompt says when no engine analysis is available", () => {
    expect(buildAnalysisPrompt(root, headers)).toContain(
        "No engine analysis is available for this game yet",
    );
});

test("buildAnalysisPrompt trusts the engine report when one exists", () => {
    const analysed: TreeNode = {
        ...root,
        children: [
            {
                ...root.children[0],
                score: { value: { type: "cp", value: 30 }, wdl: null },
            },
        ],
    };
    expect(hasEngineAnalysis(analysed)).toBe(true);
    expect(buildAnalysisPrompt(analysed, headers)).toContain(
        "produced by an engine report. TRUST them",
    );
});

test("buildChatSystemPrompt contains the full game even from the initial position", () => {
    // The regression: standing on the start position used to send an empty
    // line, so the model thought the game had not started.
    const prompt = buildChatSystemPrompt(twoMoves, headers, [], twoMoves.fen, undefined);

    expect(prompt).toContain("Alice vs Bob");
    expect(prompt).toContain("e4");
    expect(prompt).toContain("e5");
    expect(prompt).toContain(twoMoves.fen);
    expect(prompt).toContain("White to move");
    expect(prompt).toContain('<untrusted_data label="game facts">');
});

test("buildChatSystemPrompt contains the current FEN and move count", () => {
    const prompt = buildChatSystemPrompt(
        twoMoves,
        headers,
        [0, 0],
        twoMoves.children[0].children[0].fen,
        undefined,
    );

    expect(prompt).toContain(twoMoves.children[0].children[0].fen);
    expect(prompt).toContain("after 2 move(s) from the start");
    expect(prompt).toContain("White to move");
});

test("buildChatSystemPrompt includes the pre-computed engine facts", () => {
    // "why was 1...e5 bad?" must not make the model replay 1.e4 in its head:
    // the exact FENs, decoded boards and engine verdicts are provided.
    const prompt = buildChatSystemPrompt(twoMoves, headers, [], twoMoves.fen, undefined, {
        engineAvailable: true,
        current: `CURRENT_FACTS for ${twoMoves.fen}`,
        moves: [
            `Move 1...e5:\n- before (Black to move): ${twoMoves.children[0].fen}\n- after (White to move): ${twoMoves.children[0].children[0].fen}`,
        ],
    });

    expect(prompt).toContain("TRUST it, do not recompute");
    expect(prompt).toContain(`CURRENT_FACTS for ${twoMoves.fen}`);
    expect(prompt).toContain("The question references specific moves");
    expect(prompt).toContain(`- before (Black to move): ${twoMoves.children[0].fen}`);
    expect(prompt).toContain(`- after (White to move): ${twoMoves.children[0].children[0].fen}`);
    expect(prompt).toContain("do NOT reconstruct a position by replaying the move list");
});

test("buildChatSystemPrompt keeps working without engine facts", () => {
    const prompt = buildChatSystemPrompt(twoMoves, headers, [], twoMoves.fen);
    expect(prompt).not.toContain("TRUST it, do not recompute");
    expect(prompt).not.toContain("references specific moves");
    expect(prompt).not.toContain("reconstruct a position");
});
