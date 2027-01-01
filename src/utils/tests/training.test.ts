import { expect, test } from "vitest";
import { innerParsePGN } from "../chess";
import { serializeExplanationEvidence } from "../explanation";
import { collectMistakeExercises, isCorrectTrainingAnswer } from "../training";

test("collects a graded mistake and checks SAN or UCI answers", () => {
    const tree = innerParsePGN([
        { type: "San", value: "e4" },
        {
            type: "Comment",
            value: serializeExplanationEvidence({
                version: 1,
                grade: "mistake",
                best: "d4",
                loss: 160,
                accuracy: 55,
                before: { type: "cp", value: 20 },
                after: { type: "cp", value: -140 },
                line: ["d4", "d5"],
                depth: 16,
            }),
        },
    ]);
    const exercises = collectMistakeExercises(tree.root);
    expect(exercises).toHaveLength(1);
    const exercise = exercises[0];
    expect(exercise.prompt).toBe("1. White to play");
    expect(exercise.played).toBe("e4");
    expect(exercise.best).toBe("d4");
    expect(exercise.bestUci).toBe("d2d4");
    expect(exercise.explanation).toContain("classified as a mistake");

    expect(isCorrectTrainingAnswer(exercise.parent.fen, "d4", exercise.bestUci!)).toBe(true);
    expect(isCorrectTrainingAnswer(exercise.parent.fen, "d2d4", exercise.bestUci!)).toBe(true);
    expect(isCorrectTrainingAnswer(exercise.parent.fen, "Nf3", exercise.bestUci!)).toBe(false);
});

test("separates exercises made by White from exercises made by Black", () => {
    const evidence = (best: string, grade: "mistake" | "blunder") =>
        serializeExplanationEvidence({
            version: 1,
            grade,
            best,
            loss: 180,
            before: { type: "cp", value: 10 },
            after: { type: "cp", value: -170 },
        });
    const tree = innerParsePGN([
        { type: "San", value: "e4" },
        { type: "Comment", value: evidence("d4", "mistake") },
        { type: "San", value: "e5" },
        { type: "Comment", value: evidence("c5", "blunder") },
    ]);

    const all = collectMistakeExercises(tree.root);
    expect(all.map((exercise) => exercise.side)).toEqual(["white", "black"]);

    const white = collectMistakeExercises(tree.root, "white");
    expect(white).toHaveLength(1);
    expect(white[0]).toMatchObject({ side: "white", played: "e4", best: "d4" });

    const black = collectMistakeExercises(tree.root, "black");
    expect(black).toHaveLength(1);
    expect(black[0]).toMatchObject({ side: "black", played: "e5", best: "c5" });
    expect(black[0].prompt).toBe("1... Black to play");
});
