import { expect, test } from "vitest";
import { getArrowEvaluationAnchor, renderArrowEvaluationSvg } from "./arrowEvaluationLabel";

test("places the evaluation inside the arrowhead for both board orientations", () => {
    expect(getArrowEvaluationAnchor("e2", "e4", "white")).toEqual({ x: 50, y: -109.375 });
    expect(getArrowEvaluationAnchor("e2", "e4", "black")).toEqual({ x: 50, y: 209.375 });
    const white = getArrowEvaluationAnchor("d7", "f6", "white");
    expect(white.x).toBeCloseTo(213.664, 2);
    expect(white.y).toBeCloseTo(131.832, 2);
    const black = getArrowEvaluationAnchor("d7", "f6", "black");
    expect(black.x).toBeCloseTo(-113.664, 2);
    expect(black.y).toBeCloseTo(-31.832, 2);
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
    expect(positiveCp).toContain('data-emphasis="primary"');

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

test("moves the outlined text with the arrowhead when the board is flipped", () => {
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
        emphasis: "secondary",
    });

    expect(white).toContain("translate(-21.274 121.274)");
    expect(black).toContain("translate(121.274 -21.274)");
    expect(black).toContain('data-color="green"');
    expect(black).toContain('data-emphasis="secondary"');
    expect(white).not.toContain("<rect");
});

test("offers three compact outlined text sizes that fit the arrowhead area", () => {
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

    expect(small).toContain('font-size="13"');
    expect(small).toContain('stroke-width="2.08"');
    expect(medium).toContain('font-size="15"');
    expect(medium).toContain('stroke-width="2.4"');
    expect(large).toContain('font-size="17"');
    expect(large).toContain('stroke-width="2.72"');
    expect(large).toContain('paint-order="stroke fill"');
    expect(large).toContain('stroke="#ffffff"');
});

test("shrinks longer scores to prevent them spilling out of the label width budget", () => {
    const base = {
        orig: "e2" as const,
        dest: "e4" as const,
        score: { type: "cp" as const, value: -1234 },
        color: "red" as const,
        orientation: "white" as const,
    };

    expect(renderArrowEvaluationSvg({ ...base, size: "small" })).toContain('font-size="11.67"');
    expect(renderArrowEvaluationSvg({ ...base, size: "medium" })).toContain('font-size="12.78"');
    expect(renderArrowEvaluationSvg({ ...base, size: "large" })).toContain('font-size="14.17"');
});
