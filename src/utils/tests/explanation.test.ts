import { expect, test } from "vitest";
import { getMoveText, innerParsePGN } from "../chess";
import { positionFromFen } from "../chessops";
import {
    buildLiveExplanationEvidence,
    buildMoveExplanation,
    extractExplanationEvidence,
    findThreats,
    serializeExplanationEvidence,
    type ExplanationEvidence,
} from "../explanation";

const evidence: ExplanationEvidence = {
    version: 1,
    grade: "blunder",
    best: "d4",
    loss: 150,
    accuracy: 42.5,
    before: { type: "cp", value: 20 },
    after: { type: "cp", value: -130 },
    line: ["d4", "d5"],
    depth: 18,
};

test("explanation evidence survives a PGN comment round trip without hiding user comments", () => {
    const directive = serializeExplanationEvidence(evidence);
    expect(extractExplanationEvidence(`${directive} Keep this note`).text).toBe("Keep this note");

    const tree = innerParsePGN([
        { type: "San", value: "e4" },
        { type: "Comment", value: `${directive} Keep this note` },
    ]);
    const node = tree.root.children[0];
    expect(node.san).toBe("e4");
    expect(node.explanation).toEqual(evidence);
    expect(node.reviewBest).toBe("d4");
    expect(node.generatedGrade).toBe("??");
    expect(node.annotations).toContain("??");
    expect(node.comment).toBe("Keep this note");

    const exported = getMoveText(node, {
        glyphs: true,
        comments: true,
        extraMarkups: true,
    });
    expect(exported).toContain("[%ec_v 1]");
    expect(exported).toContain("[%ec_grade blunder]");
    expect(exported).toContain("[%ec_best d4]");
    expect(exported).toContain("Keep this note");

    const exportedComment = exported.slice(exported.indexOf("{") + 1, exported.lastIndexOf("}"));
    expect(extractExplanationEvidence(exportedComment).evidence).toEqual(evidence);
    const imported = innerParsePGN([
        { type: "San", value: "e4" },
        { type: "Comment", value: exportedComment },
    ]);
    expect(imported.root.children[0].explanation).toEqual(evidence);
    expect(imported.root.children[0].reviewBest).toBe("d4");
    expect(imported.root.children[0].explanation?.line).toEqual(["d4", "d5"]);
    expect(imported.root.children[0].explanation?.depth).toBe(18);
});

test("builds a readable explanation from stored engine evidence", () => {
    const tree = innerParsePGN([
        { type: "San", value: "e4" },
        { type: "Comment", value: serializeExplanationEvidence(evidence) },
    ]);
    const explanation = buildMoveExplanation(tree.root, tree.root.children[0]);
    expect(explanation).not.toBeNull();
    expect(explanation!.title).toBe("Blunder");
    expect(explanation!.best).toBe("d4");
    expect(explanation!.text).toContain("e4 is classified as a blunder.");
    expect(explanation!.text).toContain("The engine preferred d4.");
    expect(explanation!.text).toContain("about 1.5 pawns");
    expect(explanation!.text).toContain("Evaluation: +0.20 to -1.30.");
    expect(explanation!.text).toContain("Move accuracy: 42.5%.");
    expect(explanation!.text).toContain("Engine continuation (depth 18): d4 d5.");
    expect(explanation!.arrows.some((arrow) => arrow.role === "best" && arrow.dest === "d4")).toBe(
        true,
    );
});

test("detects an immediate profitable capture as a threat", () => {
    const [pos] = positionFromFen("7k/8/8/5n2/3Q4/8/8/7K b - - 0 1");
    expect(pos).not.toBeNull();
    const threats = findThreats(pos!);
    expect(
        threats.some(
            (threat) =>
                threat.san === "Nxd4" &&
                threat.kind === "capture" &&
                threat.victim === "queen" &&
                threat.from === "f5" &&
                threat.to === "d4",
        ),
    ).toBe(true);
    expect(threats[0].message).toContain("undefended queen on d4");
});

test("does not report castling onto a friendly rook as a capture threat", () => {
    const [pos] = positionFromFen("4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1");
    expect(pos).not.toBeNull();
    const threats = findThreats(pos!);
    expect(threats).toEqual([]);
});

test("detects forks and promotion threats", () => {
    const [forkPos] = positionFromFen("8/k1r5/8/8/8/2N5/8/7K w - - 0 1");
    expect(forkPos).not.toBeNull();
    const forks = findThreats(forkPos!);
    expect(
        forks.some(
            (threat) =>
                threat.kind === "fork" &&
                threat.san === "Nb5+" &&
                threat.message.includes("king on a7") &&
                threat.message.includes("rook on c7"),
        ),
    ).toBe(true);

    const [promotionPos] = positionFromFen("7k/P7/8/8/8/8/8/7K w - - 0 1");
    expect(promotionPos).not.toBeNull();
    const promotions = findThreats(promotionPos!);
    expect(promotions.some((threat) => threat.kind === "promotion")).toBe(true);
});

test("builds live coaching evidence from parent and current engine lines", () => {
    const tree = innerParsePGN([{ type: "San", value: "e4" }]);
    const node = tree.root.children[0];
    const evidence = buildLiveExplanationEvidence(
        tree.root,
        node,
        { score: { type: "cp", value: 20 }, pv: ["d2d4", "d7d5"] },
        { score: { type: "cp", value: -130 }, pv: ["e7e5"] },
    );
    expect(evidence).toMatchObject({
        grade: "mistake",
        best: "d4",
        loss: 150,
        before: { type: "cp", value: 20 },
        after: { type: "cp", value: -130 },
        line: ["d4", "d5"],
    });
    const explanation = buildMoveExplanation(tree.root, node, evidence);
    expect(explanation?.text).toContain("The engine preferred d4.");
    expect(explanation?.text).toContain("Engine continuation: d4 d5.");
});
