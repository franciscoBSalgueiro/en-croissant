import { expect, test } from "vitest";
import { getArrowEvaluationAnchor, renderArrowEvaluationSvg } from "./arrowEvaluationLabel";

test("places the evaluation at the arrow midpoint for both board orientations", () => {
    expect(getArrowEvaluationAnchor("e2", "e4", "white")).toEqual({ x: 0, y: -100 });
    expect(getArrowEvaluationAnchor("e2", "e4", "black")).toEqual({ x: 0, y: 100 });
    expect(getArrowEvaluationAnchor("d7", "f6", "white")).toEqual({ x: 100, y: 50 });
    expect(getArrowEvaluationAnchor("d7", "f6", "black")).toEqual({ x: -100, y: -50 });
});

test("formats centipawn and mate evaluations like the analysis panel", () => {
    const base = {
        orig: "e2" as const,
        dest: "e4" as const,
        color: "blue" as const,
        orientation: "white" as const,
    };

    const positiveCp = renderArrowEvaluationSvg({
        ...base,
        score: { type: "cp", value: 26 },
        size: "small" as const,
    });
    expect(positiveCp).toContain(">+0.26</text>");
    expect(positiveCp).toContain('data-color="blue"');

    const negativeCp = renderArrowEvaluationSvg({
        ...base,
        score: { type: "cp", value: -67 },
        size: "small" as const,
    });
    expect(negativeCp).toContain(">-0.67</text>");

    const mate = renderArrowEvaluationSvg({
        ...base,
        score: { type: "mate", value: 5 },
        size: "small" as const,
    });
    expect(mate).toContain(">+M5</text>");
});

test("moves the badge inward on a black-oriented board", () => {
    const white = renderArrowEvaluationSvg({
        orig: "g4",
        dest: "f3",
        score: { type: "cp", value: -12 },
        color: "green",
        orientation: "white",
        size: "small",
    });
    const black = renderArrowEvaluationSvg({
        orig: "g4",
        dest: "f3",
        score: { type: "cp", value: -12 },
        color: "green",
        orientation: "black",
        size: "small",
    });

    expect(white).toContain("translate(-50 50)");
    expect(black).toContain("translate(50 -50)");
    expect(black).toContain('data-color="green"');
});

test("scales the badge, text, and border together for each size option", () => {
    const base = {
        orig: "e2" as const,
        dest: "e4" as const,
        score: { type: "cp" as const, value: 26 },
        color: "blue" as const,
        orientation: "white" as const,
    };

    const small = renderArrowEvaluationSvg({ ...base, size: "small" });
    const medium = renderArrowEvaluationSvg({ ...base, size: "medium" });
    const large = renderArrowEvaluationSvg({ ...base, size: "large" });

    expect(small).toContain('width="76" height="32"');
    expect(small).toContain('stroke-width="2"');
    expect(small).toContain('font-size="20"');

    expect(medium).toContain('width="88" height="38"');
    expect(medium).toContain('stroke-width="2.25"');
    expect(medium).toContain('font-size="24"');

    expect(large).toContain('width="100" height="44"');
    expect(large).toContain('stroke-width="2.5"');
    expect(large).toContain('font-size="28"');
});
