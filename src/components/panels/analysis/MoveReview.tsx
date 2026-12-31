import { useContext, useMemo, useState } from "react";
import { useStore } from "zustand";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { isBasicAnnotation } from "@/utils/annotation";
import { grades, reviewGrade } from "@/utils/review";
import { formatScore, getAccuracy, resolveMateScore } from "@/utils/score";
import type { TreeNode } from "@/utils/treeReducer";
import "./MoveReview.css";

function reviewRows(root: TreeNode) {
  const rows = [];
  let node = root;
  for (let ply = 1; node.children.length; ply++) {
    const before = node;
    node = node.children[0];
    if (!node.generatedGrade && node.annotations.some(isBasicAnnotation)) continue;
    const grade = reviewGrade(node.generatedGrade, node.san, node.reviewBest);
    if (!grade) continue;
    const [, side, , , , number] = before.fen.split(" ");
    const accuracy =
      before.score && node.score
        ? getAccuracy(
            resolveMateScore(before.score.value, before.fen),
            resolveMateScore(node.score.value, node.fen),
            side === "w" ? "white" : "black",
          )
        : null;
    rows.push({ ply, grade, node, accuracy, number: number + (side === "w" ? "." : "...") });
  }
  return rows;
}

export default function MoveReview({ root }: { root: TreeNode }) {
  const store = useContext(TreeStateContext)!;
  const current = useStore(store, (s) => s.currentNode());
  const go = useStore(store, (s) => s.goToMove);
  const [errorsOnly, setErrorsOnly] = useState(false);
  const rows = useMemo(() => reviewRows(root), [root]);
  if (!rows.length) return null;
  const visible = errorsOnly
    ? rows.filter(({ grade }) => ["mistake", "blunder", "inaccuracy"].includes(grade))
    : rows;
  return (
    <section className="move-review" aria-label="Game review">
      <header>
        <strong>Key moves</strong>
        <button aria-pressed={errorsOnly} onClick={() => setErrorsOnly(!errorsOnly)}>
          Errors only
        </button>
      </header>
      <div className="review-list">
        {!visible.length && <p>No errors in the graded moves.</p>}
        {visible.map(({ ply, grade, node, accuracy, number }) => {
          const { icon, name, color } = grades[grade];
          const alternative = node.reviewBest && node.reviewBest !== node.san;
          return (
            <button
              key={ply}
              aria-current={current === node ? "step" : undefined}
              onClick={() => go(Array<number>(ply).fill(0))}
            >
              <span className="grade-mark" style={{ background: color }}>
                {icon}
              </span>
              <strong>
                {number} {node.san}
              </strong>
              <span>
                {name}
                {alternative && <small>Best {node.reviewBest}</small>}
              </span>
              <span>
                {accuracy !== null && Number.isFinite(accuracy) && accuracy.toFixed(1) + "%"}
                {node.score && <small>{formatScore(node.score.value)}</small>}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
