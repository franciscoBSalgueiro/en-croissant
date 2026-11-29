import { positionFromFen } from "@/utils/chessops";
import { resolveMateScore } from "@/utils/score";
import type { TreeNode } from "@/utils/treeReducer";

export function getChartEvaluation(
    node: Pick<TreeNode, "score" | "fen" | "children">,
): number | undefined {
    if (node.score) {
        const score = resolveMateScore(node.score.value, node.fen);
        let cp = score.value;
        if (score.type === "mate") {
            // An unresolved zero is not evidence that Black has won.
            if (score.value === 0) return undefined;
            cp = score.value > 0 ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
        }
        return 2 / (1 + Math.exp(-0.004 * cp)) - 1;
    }
    if (node.children.length === 0) {
        const [pos] = positionFromFen(node.fen);
        if (pos?.isCheckmate()) return pos.turn === "white" ? -1 : 1;
        if (pos?.isStalemate()) return 0;
    }
}
