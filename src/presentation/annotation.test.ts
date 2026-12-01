import { describe, expect, it } from "vitest";
import { ANNOTATION_GROUPS, ANNOTATION_NAGS } from "@/domain/tree";
import { ANNOTATION_INFO } from "./annotation";

describe("annotation presentation metadata", () => {
    it("keeps display metadata aligned with the domain NAG and group policies", () => {
        expect(Object.keys(ANNOTATION_INFO).sort()).toEqual(Object.keys(ANNOTATION_NAGS).sort());
        for (const [annotation, info] of Object.entries(ANNOTATION_INFO)) {
            expect(info.nag).toBe(ANNOTATION_NAGS[annotation as keyof typeof ANNOTATION_NAGS]);
            expect(info.group).toBe(
                ANNOTATION_GROUPS[annotation as keyof typeof ANNOTATION_GROUPS],
            );
        }
    });

    it("preserves established labels and colors", () => {
        expect(ANNOTATION_INFO["!!"]).toMatchObject({
            name: "Brilliant",
            translationKey: "Brilliant",
            color: "cyan",
            group: "basic",
            nag: 3,
        });
        expect(ANNOTATION_INFO["⊗"]).toMatchObject({
            name: "Miss",
            translationKey: "Miss",
            color: "red",
            nag: 9,
        });
        expect(ANNOTATION_INFO["∞"]).toMatchObject({
            name: "Unclear position",
            translationKey: "Unclear",
            group: "advantage",
            nag: 13,
        });
        expect(ANNOTATION_INFO[""]).toMatchObject({ name: "None", color: "gray", nag: 0 });
    });
});
