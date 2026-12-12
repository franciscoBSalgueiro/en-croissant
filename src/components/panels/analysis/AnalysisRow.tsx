import type { Key } from "@lichess-org/chessground/types";
import { ActionIcon, Box, CopyButton, Flex, Portal, rem, Table, Tooltip } from "@mantine/core";
import { IconCheck, IconChevronDown, IconCopy } from "@tabler/icons-react";
import type { Move } from "chessops";
import { chessgroundMove } from "chessops/compat";
import { makeFen } from "chessops/fen";
import { parseSan } from "chessops/san";
import { useAtom, useAtomValue } from "jotai";
import { type RefObject, useContext, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";
import type { Score } from "@/bindings";
import { Chessground } from "@/chessground/Chessground";
import MoveCell from "@/components/common/MoveCell";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import {
  moveHighlightAtom,
  moveNotationTypeAtom,
  previewBoardOnHoverAtom,
  scoreTypeFamily,
} from "@/state/atoms";
import { makeLan } from "@/utils/chess";
import { positionFromFen } from "@/utils/chessops";
import { formatScore } from "@/utils/score";
import ScoreBubble from "./ScoreBubble";

function AnalysisRow({
  engine,
  score,
  moves,
  halfMoves,
  threat,
  fen,
  orientation,
}: {
  engine: string;
  score: Score;
  moves: string[];
  halfMoves: number;
  threat: boolean;
  fen: string;
  orientation: "white" | "black";
}) {
  const [open, setOpen] = useState<boolean>(false);
  const { t } = useTranslation();

  const allMoves = moves;
  const visibleMoves = open ? allMoves : allMoves.slice(0, 12);
  const engineOutput = [engine, formatScore(score.value), allMoves.join(" ")]
    .filter(Boolean)
    .join(" ");

  const [pos] = positionFromFen(fen);
  const moveInfo = [];
  if (pos) {
    for (const san of visibleMoves) {
      const move = parseSan(pos, san);
      if (!move) break;
      pos.play(move);
      const fen = makeFen(pos.toSetup());
      const lastMove = chessgroundMove(move);
      const isCheck = pos.isCheck();
      moveInfo.push({ fen, san, move, lastMove, isCheck });
    }
  }

  const ref = useRef<HTMLTableRowElement>(null);
  const [evalDisplay, setEvalDisplay] = useAtom(scoreTypeFamily(engine));

  return (
    <Table.Tr ref={ref} style={{ verticalAlign: "top" }}>
      <Table.Td width={70}>
        <ScoreBubble
          size="md"
          score={score}
          evalDisplay={evalDisplay}
          setEvalDisplay={setEvalDisplay}
        />
      </Table.Td>
      <Table.Td>
        <Flex
          direction="row"
          wrap="wrap"
          style={{
            height: open ? "100%" : 35,
            overflow: "hidden",
            alignItems: "center",
          }}
        >
          {moveInfo.map(({ san, fen, move, lastMove, isCheck }, index) => (
            <BoardPopover
              rowRef={ref}
              key={index}
              san={san}
              move={move}
              index={index}
              moves={allMoves}
              halfMoves={halfMoves}
              threat={threat}
              fen={fen}
              orientation={orientation}
              lastMove={lastMove}
              isCheck={isCheck}
            />
          ))}
        </Flex>
      </Table.Td>
      <Table.Th>
        <Flex direction="column" align="center" gap={4}>
          <ActionIcon
            style={{
              transition: "transform 200ms ease",
              transform: open ? "rotate(180deg)" : "none",
            }}
            onClick={() => setOpen(!open)}
          >
            <IconChevronDown size={16} />
          </ActionIcon>
          {open && (
            <CopyButton value={engineOutput} timeout={2000}>
              {({ copied, copy }) => (
                <Tooltip
                  label={copied ? t("Common.Copied") : t("Menu.Edit.Copy")}
                  withArrow
                  position="right"
                >
                  <ActionIcon
                    color={copied ? "teal" : undefined}
                    variant="subtle"
                    onClick={copy}
                    aria-label={copied ? t("Common.Copied") : t("Menu.Edit.Copy")}
                  >
                    {copied ? (
                      <IconCheck style={{ width: rem(16) }} />
                    ) : (
                      <IconCopy style={{ width: rem(16) }} />
                    )}
                  </ActionIcon>
                </Tooltip>
              )}
            </CopyButton>
          )}
        </Flex>
      </Table.Th>
    </Table.Tr>
  );
}

function BoardPopover({
  san,
  move,
  lastMove,
  isCheck,
  index,
  moves,
  halfMoves,
  threat,
  fen,
  orientation,
  rowRef,
}: {
  san: string;
  move: Move;
  lastMove: Key[];
  isCheck: boolean;
  index: number;
  moves: string[];
  halfMoves: number;
  threat: boolean;
  fen: string;
  orientation: "white" | "black";
  rowRef: RefObject<HTMLTableRowElement | null>;
}) {
  const total_moves = halfMoves + index + 1 + (threat ? 1 : 0);
  const is_white = total_moves % 2 === 1;
  const move_number = Math.ceil(total_moves / 2);
  const store = useContext(TreeStateContext)!;
  const makeMoves = useStore(store, (s) => s.makeMoves);
  const preview = useAtomValue(previewBoardOnHoverAtom);
  const moveHighlight = useAtomValue(moveHighlightAtom);
  const moveNotationType = useAtomValue(moveNotationTypeAtom);

  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const isHovering = position !== null;

  useLayoutEffect(() => {
    if (!preview || !isHovering) return;
    const updatePosition = () => {
      const rect = rowRef.current?.getBoundingClientRect();
      if (rect) {
        setPosition({ left: rect.left, top: rect.bottom });
      }
    };
    document.addEventListener("analysis-panel-scroll", updatePosition);
    return () => {
      document.removeEventListener("analysis-panel-scroll", updatePosition);
    };
  }, [preview, isHovering, rowRef]);

  const displayMove =
    moveNotationType === "lan" ? makeLan({ move, san } as Parameters<typeof makeLan>[0]) : san;

  return (
    <>
      <Box
        onMouseEnter={() => {
          const rect = rowRef.current?.getBoundingClientRect();
          if (rect) {
            setPosition({ left: rect.left, top: rect.bottom });
          }
        }}
        onMouseLeave={() => setPosition(null)}
      >
        {(index === 0 || is_white) && `${move_number.toString()}${is_white ? "." : "..."}`}
        <MoveCell
          move={displayMove}
          isCurrentVariation={false}
          annotations={[]}
          onContextMenu={() => undefined}
          isStart={false}
          onClick={() => {
            if (!threat) {
              makeMoves({ payload: moves.slice(0, index + 1) });
            }
          }}
        />
      </Box>
      {preview && position && (
        <Portal>
          <Box
            w={200}
            style={{
              top: position.top,
              left: position.left,
            }}
            pos="fixed"
          >
            <Chessground
              fen={fen}
              coordinates={false}
              viewOnly
              orientation={orientation}
              lastMove={moveHighlight ? lastMove : undefined}
              turnColor={is_white ? "black" : "white"}
              check={moveHighlight && isCheck}
              drawable={{
                enabled: true,
                visible: true,
                defaultSnapToValidMove: true,
                eraseOnMovablePieceClick: true,
              }}
            />
          </Box>
        </Portal>
      )}
    </>
  );
}

export default AnalysisRow;
