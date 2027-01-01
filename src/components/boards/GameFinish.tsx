import { useEffect, useState } from "react";
import type { GameResult } from "@/bindings";
import "./GameFinish.css";

const reasons = {
  checkmate: "Checkmate",
  resignation: "Resignation",
  timeout: "Time expired",
  abandonment: "Abandonment",
  stalemate: "Stalemate",
  agreement: "Agreement",
  insufficientMaterial: "Insufficient material",
  threefoldRepetition: "Threefold repetition",
  fiftyMoveRule: "Fifty move rule",
};

export default function GameFinish({
  result,
  celebrate,
}: {
  result: GameResult;
  celebrate: boolean;
}) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 3400);
    return () => window.clearTimeout(timer);
  }, []);
  if (!visible) return null;
  const title =
    result.type === "draw" ? "Draw" : result.type === "whiteWins" ? "White wins" : "Black wins";
  return (
    <div className="game-finish" role="status">
      {celebrate &&
        Array.from({ length: 40 }, (_, i) => (
          <i
            key={i}
            aria-hidden
            style={{
              left: ((i * 37) % 100) + "%",
              background: ["#a5d86b", "#ffd166", "#63cddb", "#fff1bc"][i % 4],
              animationDelay: ((i * 137) % 810) + "ms",
              animationDuration: 1500 + ((i * 191) % 800) + "ms",
            }}
          />
        ))}
      <div>
        <span aria-hidden>
          {result.type === "draw" ? "½" : result.type === "whiteWins" ? "♔" : "♚"}
        </span>
        <strong>{title}</strong>
        <small>{reasons[result.reason]}</small>
      </div>
    </div>
  );
}
