import type { DrawShape } from "@lichess-org/chessground/draw";
import type { BoardShape } from "@/domain/tree";

type Assert<T extends true> = T;
type Extends<From, To> = [From] extends [To] ? true : false;

export type BoardShapeFitsChessground = Assert<Extends<BoardShape, DrawShape>>;
export type ChessgroundFitsBoardShape = Assert<Extends<DrawShape, BoardShape>>;

export type LegacySentinelFitsBoardShape = Assert<Extends<"a0", BoardShape["orig"]>>;
