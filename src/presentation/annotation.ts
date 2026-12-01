import type { MantineColor } from "@mantine/core";
import { ANNOTATION_GROUPS, ANNOTATION_NAGS, type Annotation } from "@/domain/tree";
export type { Annotation } from "@/domain/tree";

export interface AnnotationInfo {
    group?: "basic" | "advantage";
    name: string;
    translationKey?: string;
    color?: MantineColor;
    nag: number;
}

type AnnotationDisplayInfo = Omit<AnnotationInfo, "group" | "nag">;

const annotationDisplayInfo: Record<Annotation, AnnotationDisplayInfo> = {
    "": { name: "None", color: "gray" },
    "!!": { name: "Brilliant", translationKey: "Brilliant", color: "cyan" },
    "!": { name: "Good", translationKey: "Good", color: "teal" },
    "!?": { name: "Interesting", translationKey: "Interesting", color: "lime" },
    "?!": { name: "Dubious", translationKey: "Dubious", color: "yellow" },
    "?": { name: "Mistake", translationKey: "Mistake", color: "orange" },
    "??": { name: "Blunder", translationKey: "Blunder", color: "red" },
    "+-": { name: "White is winning", translationKey: "WhiteWinning" },
    "±": { name: "White has a clear advantage", translationKey: "WhiteAdvantage" },
    "⩲": { name: "White has a slight advantage", translationKey: "WhiteEdge" },
    "=": { name: "Equal position", translationKey: "Equal" },
    "∞": { name: "Unclear position", translationKey: "Unclear" },
    "⩱": { name: "Black has a slight advantage", translationKey: "BlackEdge" },
    "∓": { name: "Black has a clear advantage", translationKey: "BlackAdvantage" },
    "-+": { name: "Black is winning", translationKey: "BlackWinning" },
    N: { name: "Novelty", translationKey: "Novelty" },
    "↑↑": { name: "Development", translationKey: "Development" },
    "↑": { name: "Initiative", translationKey: "Initiative" },
    "→": { name: "Attack", translationKey: "Attack" },
    "⇆": { name: "Counterplay", translationKey: "Counterplay" },
    "=∞": { name: "With compensation", translationKey: "WithCompensation" },
    "⊕": { name: "Time Trouble", translationKey: "TimeTrouble" },
    "∆": { name: "With the idea", translationKey: "WithIdea" },
    "□": { name: "Only move", translationKey: "OnlyMove" },
    "⨀": { name: "Zugzwang", translationKey: "Zugzwang" },
    "⊗": { name: "Miss", translationKey: "Miss", color: "red" },
};

export const ANNOTATION_INFO: Record<Annotation, AnnotationInfo> = Object.fromEntries(
    Object.entries(annotationDisplayInfo).map(([annotation, display]) => [
        annotation,
        {
            ...display,
            group: ANNOTATION_GROUPS[annotation as Annotation],
            nag: ANNOTATION_NAGS[annotation as Annotation],
        },
    ]),
) as Record<Annotation, AnnotationInfo>;
