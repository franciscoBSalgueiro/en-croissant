import { getNodeAtPath, type TreeNode } from "@/domain/tree";

export interface NextPositionInput {
    root: TreeNode;
    position: number[];
    practicePath: number[] | null;
}

export interface NextPositionResult {
    position: number[];
    sound?: { capture: boolean; check: boolean };
}

/** Computes the next tree position and sound cue without mutating UI or store state. */
export function nextPosition({
    root,
    position,
    practicePath,
}: NextPositionInput): NextPositionResult {
    if (practicePath && position.length >= practicePath.length) return { position };

    const childIndex = practicePath ? practicePath[position.length] : 0;
    const child = getNodeAtPath(root, position).children[childIndex];
    if (!child?.move || !child.san) return { position };

    return {
        position: [...position, childIndex],
        sound: { capture: child.san.includes("x"), check: child.san.includes("+") },
    };
}
