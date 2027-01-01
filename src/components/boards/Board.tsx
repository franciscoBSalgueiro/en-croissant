import type { DrawBrushes, DrawShape } from "@lichess-org/chessground/draw";
import { ActionIcon, Box, Center, Group, Text, useMantineTheme } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconChevronRight } from "@tabler/icons-react";
import {
  makeSquare,
  makeUci,
  type NormalMove,
  type Piece,
  parseSquare,
  parseUci,
  type SquareName,
} from "chessops";
import { chessgroundDests, chessgroundMove } from "chessops/compat";
import { makeFen, parseFen } from "chessops/fen";
import { makeSan } from "chessops/san";
import { useAtom, useAtomValue } from "jotai";
import { memo, useCallback, useContext, useMemo, useState } from "react";
import { useHotkeys } from "react-hotkeys-hook";
import { useTranslation } from "react-i18next";
import { match } from "ts-pattern";
import { useStore } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { Chessground, type ChessgroundRef } from "@/chessground/Chessground";
import {
  arrowEvaluationSizeAtom,
  autoPromoteAtom,
  bestMovesFamily,
  currentEvalOpenAtom,
  currentShowCommentsAtom,
  currentTabAtom,
  deckAtomFamily,
  enableBoardScrollAtom,
  eraseDrawablesOnClickAtom,
  forcedEnPassantAtom,
  is3dAtom,
  materialDisplayAtom,
  mistakeTrainingPhaseAtom,
  moveHighlightAtom,
  moveInputAtom,
  practiceCardStartTimeAtom,
  practiceSessionStatsAtom,
  practiceStateAtom,
  showArrowEvaluationsAtom,
  showArrowsAtom,
  showConsecutiveArrowsAtom,
  showCoordinatesAtom,
  showDestsAtom,
  showVisualExplanationsAtom,
  showVariationArrowsAtom,
  snapArrowsAtom,
} from "@/state/atoms";
import { keyMapAtom } from "@/state/keybinds";
import classes from "@/styles/Chessboard.module.css";
import { ANNOTATION_INFO, isBasicAnnotation } from "@/utils/annotation";
import { getMoveDestination, getVariationLine } from "@/utils/chess";
import {
  chessopsError,
  forceEnPassant,
  positionFromFen,
  squareToCoordinates,
} from "@/utils/chessops";
import { getTabFile, getTabGameNumber } from "@/utils/tabs";
import ShowMaterial from "../common/ShowMaterial";
import { TreeStateContext } from "../common/TreeStateContext";
import FideInfo from "../databases/FideInfo";
import { updateCardPerformance } from "../files/opening";
import { arrowColors } from "../panels/analysis/BestMoves";
import { reviewGrade } from "@/utils/review";
import { buildMoveExplanation, type ExplanationArrow } from "@/utils/explanation";
import { getNodeAtPath } from "@/utils/treeReducer";
import { MISTAKE_TRAINING_MOVE_EVENT, type MistakeTrainingMoveDetail } from "@/utils/training";
import AnnotationHint from "./AnnotationHint";
import { renderArrowEvaluationSvg } from "./arrowEvaluationLabel";
import { BoardBar } from "./BoardBar";
import Clock from "./Clock";
import EvalBar from "./EvalBar";
import MoveInput from "./MoveInput";
import PromotionModal from "./PromotionModal";
import { usePendingPromotion } from "./usePendingPromotion";

const LARGE_BRUSH = 11;
const MEDIUM_BRUSH = 7.5;
const SMALL_BRUSH = 4;
// Larger arrowhead so the outlined evaluation text fits inside its centroid.
const LABELLED_ARROW_BRUSH = 13;
const BAR_HEIGHT = "1.9rem";

function explanationBrush({ role, tone }: ExplanationArrow) {
  if (role === "best") return "reviewBest";
  if (role === "threat") return "reviewThreat";
  if (tone === "bad") return "reviewBad";
  if (tone === "warning") return "reviewWarn";
  if (tone === "good") return "reviewGood";
  return "reviewInfo";
}

interface ChessboardProps {
  editingMode: boolean;
  analysisMode?: boolean;
  viewOnly?: boolean;
  disableVariations?: boolean;
  movable?: "both" | "white" | "black" | "turn" | "none";
  boardRef: React.MutableRefObject<HTMLDivElement | null>;
  whiteTime?: number;
  blackTime?: number;
  practicing?: boolean;
  selectedPiece?: Piece | null;
  onMove?: (uci: string) => void;
  cgRef?: React.Ref<ChessgroundRef>;
  enablePremoves?: boolean;
}

function Board({
  editingMode,
  analysisMode = false,
  viewOnly,
  disableVariations,
  movable = "turn",
  boardRef,
  whiteTime,
  blackTime,
  practicing,
  selectedPiece,
  onMove,
  cgRef,
  enablePremoves = false,
}: ChessboardProps) {
  const { t } = useTranslation();

  const is3d = useAtomValue(is3dAtom);

  const store = useContext(TreeStateContext)!;

  const root = useStore(store, (s) => s.root);
  const rootFen = useStore(store, (s) => s.root.fen);
  const position = useStore(store, (s) => s.position);
  const moves = useStore(
    store,
    useShallow((s) => getVariationLine(s.root, s.position)),
  );
  const headers = useStore(store, (s) => s.headers);
  const currentNode = useStore(store, (s) => s.currentNode());

  const arrows = useAtomValue(
    bestMovesFamily({
      fen: rootFen,
      gameMoves: moves,
    }),
  );

  const goToNext = useStore(store, (s) => s.goToNext);
  const goToPrevious = useStore(store, (s) => s.goToPrevious);
  const storeMakeMove = useStore(store, (s) => s.makeMove);
  const setHeaders = useStore(store, (s) => s.setHeaders);
  const clearShapes = useStore(store, (s) => s.clearShapes);
  const setShapes = useStore(store, (s) => s.setShapes);
  const setFen = useStore(store, (s) => s.setFen);

  const [pos, error] = positionFromFen(currentNode.fen);
  const [whiteFideOpen, setWhiteFideOpen] = useState(false);
  const [blackFideOpen, setBlackFideOpen] = useState(false);

  const moveInput = useAtomValue(moveInputAtom);
  const showDests = useAtomValue(showDestsAtom);
  const moveHighlight = useAtomValue(moveHighlightAtom);
  const showArrows = useAtomValue(showArrowsAtom);
  const showArrowEvaluations = useAtomValue(showArrowEvaluationsAtom);
  const arrowEvaluationSize = useAtomValue(arrowEvaluationSizeAtom);
  const showVisualExplanations = useAtomValue(showVisualExplanationsAtom);
  const trainingPhase = useAtomValue(mistakeTrainingPhaseAtom);
  const showVariationArrows = useAtomValue(showVariationArrowsAtom);
  const showConsecutiveArrows = useAtomValue(showConsecutiveArrowsAtom);
  const eraseDrawablesOnClick = useAtomValue(eraseDrawablesOnClickAtom);
  const autoPromote = useAtomValue(autoPromoteAtom);
  const forcedEP = useAtomValue(forcedEnPassantAtom);
  const showCoordinates = useAtomValue(showCoordinatesAtom);
  const materialDisplay = useAtomValue(materialDisplayAtom);

  const explanation = useMemo(() => {
    if (
      !analysisMode ||
      !showVisualExplanations ||
      trainingPhase === "guess" ||
      practicing ||
      editingMode ||
      !position.length
    ) {
      return null;
    }
    const parent = getNodeAtPath(root, position.slice(0, -1));
    return buildMoveExplanation(parent, currentNode);
  }, [
    analysisMode,
    showVisualExplanations,
    trainingPhase,
    practicing,
    editingMode,
    position,
    root,
    currentNode,
  ]);

  let dests: Map<SquareName, SquareName[]> = pos ? chessgroundDests(pos) : new Map();
  if (forcedEP && pos) {
    dests = forceEnPassant(dests, pos);
  }

  const [pendingMove, setPendingMove] = usePendingPromotion(currentNode.fen);

  const turn = pos?.turn || "white";
  const orientation = headers.orientation || "white";
  const toggleOrientation = () =>
    setHeaders({
      ...headers,
      fen: root.fen,
      orientation: orientation === "black" ? "white" : "black",
    });

  const keyMap = useAtomValue(keyMapAtom);
  useHotkeys(keyMap.SWAP_ORIENTATION.keys, () => toggleOrientation());
  const currentTab = useAtomValue(currentTabAtom);
  const tabFile = getTabFile(currentTab);
  const [evalOpen, setEvalOpen] = useAtom(currentEvalOpenAtom);

  const [deck, setDeck] = useAtom(
    deckAtomFamily({
      file: tabFile?.path || "",
      game: getTabGameNumber(currentTab),
    }),
  );

  const [practiceState, setPracticeState] = useAtom(practiceStateAtom);
  const [sessionStats, setSessionStats] = useAtom(practiceSessionStatsAtom);
  const cardStartTime = useAtomValue(practiceCardStartTimeAtom);

  async function makeMove(move: NormalMove) {
    if (!pos) return;
    const san = makeSan(pos, move);
    if (analysisMode && trainingPhase === "guess") {
      window.dispatchEvent(
        new CustomEvent<MistakeTrainingMoveDetail>(MISTAKE_TRAINING_MOVE_EVENT, {
          detail: { uci: makeUci(move), san },
        }),
      );
      setPendingMove(null);
      return;
    }
    if (practicing) {
      const c = deck.positions.find((c) => c.fen === currentNode.fen);
      if (!c) {
        return;
      }

      const i = deck.positions.indexOf(c);
      const timeTaken = Date.now() - cardStartTime;

      if (san !== c.answer) {
        if (sessionStats.mode !== "full") {
          updateCardPerformance(setDeck, i, c.card, 1);
        }
        setPracticeState({
          phase: "incorrect",
          currentFen: c.fen,
          answer: c.answer,
          playedMove: san,
          positionIndex: i,
          timeTaken,
        });
        setSessionStats((prev) => ({
          ...prev,
          incorrect: prev.incorrect + 1,
          streak: 0,
        }));
        notifications.show({
          title: t("Common.Incorrect"),
          message: t("Board.Practice.CorrectMoveWas", { move: c.answer }),
          color: "red",
        });
        await new Promise((resolve) => setTimeout(resolve, 500));
        goToNext();
      } else {
        storeMakeMove({
          payload: move,
        });
        setPendingMove(null);
        setPracticeState({
          phase: "correct",
          currentFen: c.fen,
          answer: c.answer,
          positionIndex: i,
          timeTaken,
        });
      }
    } else {
      storeMakeMove({
        payload: move,
        clock: pos.turn === "white" ? whiteTime : blackTime,
      });
      setPendingMove(null);

      if (onMove) {
        onMove(makeUci(move));
      }
    }
  }

  let shapes: DrawShape[] = [];
  if (showArrows && evalOpen && arrows.size > 0 && pos) {
    const entries = Array.from(arrows.entries()).sort((a, b) => a[0] - b[0]);
    for (const [i, moves] of entries) {
      if (i < 4) {
        const bestWinChance = moves[0].winChance;
        for (const [j, { pv, winChance, score }] of moves.entries()) {
          const posClone = pos.clone();
          let prevSquare = null;
          for (const [ii, uci] of pv.entries()) {
            const m = parseUci(uci)! as NormalMove;

            posClone.play(m);
            const from = makeSquare(m.from)!;
            const to = makeSquare(m.to)!;
            if (prevSquare === null) {
              prevSquare = from;
            }
            const brushSize = match(bestWinChance - winChance)
              .when(
                (d) => d < 2.5,
                () => LARGE_BRUSH,
              )
              .when(
                (d) => d < 5,
                () => MEDIUM_BRUSH,
              )
              .otherwise(() => SMALL_BRUSH);

            if (ii === 0 || (showConsecutiveArrows && j === 0 && ii % 2 === 0)) {
              const labelledArrow = ii === 0 && showArrowEvaluations;
              if (
                ii < 5 && // max 3 arrows
                !shapes.find((s) => s.orig === from && s.dest === to) &&
                prevSquare === from
              ) {
                shapes.push({
                  orig: from,
                  dest: to,
                  brush: j === 0 ? arrowColors[i].strong : arrowColors[i].pale,
                  modifiers: {
                    lineWidth: labelledArrow ? LABELLED_ARROW_BRUSH : brushSize,
                  },
                  customSvg: labelledArrow
                    ? {
                        html: renderArrowEvaluationSvg({
                          orig: from,
                          dest: to,
                          score,
                          color: arrowColors[i].strong,
                          orientation,
                          size: arrowEvaluationSize,
                          emphasis: j === 0 ? "primary" : "secondary",
                        }),
                        center: "orig",
                      }
                    : undefined,
                });
                prevSquare = to;
              } else {
                break;
              }
            }
          }
        }
      }
    }
  }

  // Variation arrows: show all children moves when there are alternatives
  if (showVariationArrows && !practicing && currentNode.children.length > 1) {
    for (const child of currentNode.children) {
      if (child.move) {
        const m = child.move as NormalMove;
        const from = makeSquare(m.from);
        const to = makeSquare(m.to);
        if (from && to && !shapes.find((s) => s.orig === from && s.dest === to)) {
          shapes.push({
            orig: from,
            dest: to,
            brush: "variation",
            modifiers: {
              lineWidth: MEDIUM_BRUSH,
            },
          });
        }
      }
    }
  }

  if (explanation && !practicing && !editingMode) {
    for (const arrow of explanation.arrows) {
      if (
        arrow.orig !== arrow.dest &&
        !shapes.find((shape) => shape.orig === arrow.orig && shape.dest === arrow.dest)
      ) {
        shapes.push({
          orig: arrow.orig,
          dest: arrow.dest,
          brush: explanationBrush(arrow),
          modifiers: {
            lineWidth: arrow.role === "threat" ? 6.5 : arrow.role === "best" ? 8 : 9,
          },
        });
      }
    }
  }

  const awaitingMove = practicing && practiceState.phase === "waiting";
  if (!awaitingMove && currentNode.shapes.length > 0) {
    shapes = shapes.concat(currentNode.shapes.filter((shape) => is3d || shape.dest));
  }

  const highlighted =
    !is3d && !awaitingMove ? currentNode.shapes.filter((shape) => !shape.dest) : [];
  const explanationHighlights =
    explanation && !is3d && !awaitingMove && !editingMode ? explanation.highlights : [];
  const hasClock =
    whiteTime !== undefined ||
    blackTime !== undefined ||
    !!headers.time_control ||
    !!headers.white_time_control ||
    !!headers.black_time_control;

  const practiceLock = !!practicing && !deck.positions.find((c) => c.fen === currentNode.fen);

  const movableColor: "white" | "black" | "both" | undefined = useMemo(() => {
    return practiceLock
      ? undefined
      : editingMode
        ? "both"
        : match(movable)
            .with("white", () => "white" as const)
            .with("black", () => "black" as const)
            .with("turn", () => turn)
            .with("both", () => "both" as const)
            .with("none", () => undefined)
            .exhaustive();
  }, [practiceLock, editingMode, movable, turn]);

  const theme = useMantineTheme();
  const color = ANNOTATION_INFO[currentNode.annotations[0]]?.color || "gray";
  const lightColor = theme.colors[color][6];
  const darkColor = theme.colors[color][8];

  const [enableBoardScroll] = useAtom(enableBoardScrollAtom);
  const [snapArrows] = useAtom(snapArrowsAtom);
  const showComments = useAtomValue(currentShowCommentsAtom);
  const visualAnnotation = showComments ? currentNode.annotations[0] : "";

  const setBoardFen = useCallback(
    (fen: string) => {
      if (!fen || !editingMode) {
        return;
      }
      const newFen = `${fen} ${currentNode.fen.split(" ").slice(1).join(" ")}`;

      if (newFen !== currentNode.fen) {
        setFen(newFen);
      }
    },
    [editingMode, currentNode, setFen],
  );

  useHotkeys(keyMap.TOGGLE_EVAL_BAR.keys, () => setEvalOpen((e) => !e));

  const square = getMoveDestination(currentNode);
  const grade =
    !practicing &&
    !editingMode &&
    (currentNode.generatedGrade || !currentNode.annotations.some(isBasicAnnotation))
      ? reviewGrade(currentNode.generatedGrade, currentNode.san, currentNode.reviewBest)
      : undefined;

  const lastMove =
    currentNode.move && square !== undefined
      ? [chessgroundMove(currentNode.move)[0], makeSquare(square)!]
      : undefined;

  const mate = pos?.isCheckmate();
  const evaluation = mate
    ? { value: { type: "mate" as const, value: turn === "white" ? -1 : 1 }, wdl: null }
    : currentNode.score;
  const topPlayer = orientation === "white" ? headers.black : headers.white;
  const bottomPlayer = orientation === "white" ? headers.white : headers.black;

  return (
    <>
      <Box w="100%" h="100%" style={{ containerType: "size" }}>
        <Box
          style={{
            display: "flex",
            flexDirection: "column",
            width: "100%",
            height: "100%",
            gap: "0.5rem",
            flexWrap: "nowrap",
            overflow: "hidden",
            margin: "0 auto",
            maxWidth: `calc(100cqh - 2 * ${BAR_HEIGHT} - 1rem + 25px + var(--mantine-spacing-sm))`,
          }}
        >
          <BoardBar
            name={topPlayer}
            rating={orientation === "white" ? headers.black_elo : headers.white_elo}
            onNameClick={() => {
              if (orientation === "white") {
                setBlackFideOpen(true);
              } else {
                setWhiteFideOpen(true);
              }
            }}
            height={BAR_HEIGHT}
          >
            <ShowMaterial
              fen={currentNode.fen}
              color={orientation === "white" ? "black" : "white"}
              mode={materialDisplay}
            />
            {hasClock && (
              <Clock
                color={orientation === "black" ? "white" : "black"}
                turn={turn}
                whiteTime={whiteTime}
                blackTime={blackTime}
              />
            )}
          </BoardBar>
          <Group
            style={{
              position: "relative",
              flexWrap: "nowrap",
              flex: 1,
              minHeight: 0,
            }}
            gap="sm"
          >
            {showComments &&
              (grade || currentNode.annotations.length > 0) &&
              currentNode.move &&
              square !== undefined && (
                <Box
                  pl="calc(25px + var(--mantine-spacing-sm))"
                  w="100%"
                  h="100%"
                  pos="absolute"
                  style={{ pointerEvents: "none" }}
                >
                  <Box pos="relative" w="100%" h="100%">
                    <AnnotationHint
                      orientation={orientation}
                      square={square}
                      grade={grade}
                      annotation={currentNode.annotations[0] ?? ""}
                    />
                  </Box>
                </Box>
              )}
            <Box
              h="100%"
              style={{
                width: 25,
              }}
            >
              {!evalOpen && (
                <Center h="100%" w="100%">
                  <ActionIcon
                    size="1rem"
                    onClick={() => setEvalOpen(true)}
                    onContextMenu={(e) => {
                      setEvalOpen(true);
                      e.preventDefault();
                    }}
                  >
                    <IconChevronRight />
                  </ActionIcon>
                </Center>
              )}
              {evalOpen && <EvalBar score={evaluation} orientation={orientation} mate={mate} />}
            </Box>
            <Box
              style={
                isBasicAnnotation(visualAnnotation)
                  ? {
                      "--light-color": lightColor,
                      "--dark-color": darkColor,
                    }
                  : undefined
              }
              className={`${classes.chessboard} ${is3d ? "is3d" : ""}`}
              ref={boardRef}
              onClick={() => {
                eraseDrawablesOnClick && clearShapes();
              }}
              onWheel={(e) => {
                if (enableBoardScroll) {
                  if (e.deltaY > 0) {
                    goToNext();
                  } else {
                    goToPrevious();
                  }
                }
              }}
            >
              {explanationHighlights.map(({ square, tone }) => {
                const parsed = parseSquare(square);
                if (parsed === undefined) return null;
                const { file, rank } = squareToCoordinates(parsed, orientation);
                const color =
                  tone === "bad"
                    ? "#d63939"
                    : tone === "warning"
                      ? "#f08c00"
                      : tone === "good"
                        ? "#2f9e44"
                        : "#228be6";
                return (
                  <span
                    key={`explanation-${square}`}
                    aria-hidden
                    style={{
                      position: "absolute",
                      zIndex: 3,
                      width: "12.5%",
                      height: "12.5%",
                      left: `${(file - 1) * 12.5}%`,
                      bottom: `${(rank - 1) * 12.5}%`,
                      pointerEvents: "none",
                      background: color,
                      opacity: 0.24,
                      boxShadow: `inset 0 0 0 2px ${color}`,
                    }}
                  />
                );
              })}
              {highlighted.map(({ orig, brush }) => {
                const square = parseSquare(orig);
                if (square === undefined) return null;
                const { file, rank } = squareToCoordinates(square, orientation);
                const color =
                  brush === "red"
                    ? "#fa4141"
                    : brush === "blue"
                      ? "#3698ff"
                      : brush === "yellow"
                        ? "#ffce32"
                        : "#42c573";
                return (
                  <span
                    key={orig}
                    aria-hidden
                    style={{
                      position: "absolute",
                      zIndex: 3,
                      width: "12.5%",
                      height: "12.5%",
                      left: (file - 1) * 12.5 + "%",
                      bottom: (rank - 1) * 12.5 + "%",
                      pointerEvents: "none",
                      background: color,
                      opacity: 0.3,
                    }}
                  />
                );
              })}
              <PromotionModal
                pendingMove={pendingMove}
                cancelMove={() => setPendingMove(null)}
                confirmMove={(p) => {
                  if (pendingMove) {
                    makeMove({
                      from: pendingMove.from,
                      to: pendingMove.to,
                      promotion: p,
                    });
                  }
                }}
                turn={turn}
                orientation={orientation}
              />

              <Chessground
                ref={cgRef}
                setBoardFen={setBoardFen}
                orientation={orientation}
                fen={currentNode.fen}
                animation={{ enabled: !editingMode }}
                coordinates={showCoordinates !== "no"}
                coordinatesOnSquares={showCoordinates === "all"}
                movable={{
                  free: editingMode,
                  color: movableColor,
                  dests:
                    editingMode || viewOnly
                      ? undefined
                      : disableVariations && currentNode.children.length > 0
                        ? undefined
                        : dests,
                  showDests,
                  events: {
                    after(orig, dest, metadata) {
                      if (!editingMode) {
                        const from = parseSquare(orig)!;
                        const to = parseSquare(dest)!;

                        if (pos) {
                          if (
                            pos.board.get(from)?.role === "pawn" &&
                            ((dest[1] === "8" && turn === "white") ||
                              (dest[1] === "1" && turn === "black"))
                          ) {
                            if (autoPromote && !metadata.ctrlKey) {
                              makeMove({
                                from,
                                to,
                                promotion: "queen",
                              });
                            } else {
                              setPendingMove({
                                from,
                                to,
                              });
                            }
                          } else {
                            makeMove({
                              from,
                              to,
                            });
                          }
                        }
                      }
                    },
                  },
                }}
                events={{
                  select: (key) => {
                    if (editingMode && selectedPiece) {
                      const square = parseSquare(key);
                      if (square) {
                        const setup = parseFen(currentNode.fen).unwrap();
                        setup.board.set(square, selectedPiece);
                        setFen(makeFen(setup));
                      }
                    }
                  },
                }}
                turnColor={turn}
                check={moveHighlight && pos?.isCheck()}
                lastMove={moveHighlight && !editingMode ? lastMove : undefined}
                premovable={{
                  enabled: enablePremoves && !editingMode && !viewOnly,
                }}
                draggable={{
                  enabled: true,
                  deleteOnDropOff: editingMode,
                }}
                drawable={{
                  enabled: true,
                  visible: true,
                  defaultSnapToValidMove: snapArrows,
                  autoShapes: shapes,
                  brushes: {
                    reviewBad: {
                      key: "reviewBad",
                      color: "#d63939",
                      opacity: 0.8,
                      lineWidth: 9,
                    },
                    reviewWarn: {
                      key: "reviewWarn",
                      color: "#f08c00",
                      opacity: 0.8,
                      lineWidth: 9,
                    },
                    reviewGood: {
                      key: "reviewGood",
                      color: "#228be6",
                      opacity: 0.78,
                      lineWidth: 9,
                    },
                    reviewInfo: {
                      key: "reviewInfo",
                      color: "#228be6",
                      opacity: 0.78,
                      lineWidth: 9,
                    },
                    reviewBest: {
                      key: "reviewBest",
                      color: "#2f9e44",
                      opacity: 0.82,
                      lineWidth: 8,
                    },
                    reviewThreat: {
                      key: "reviewThreat",
                      color: "#f08c00",
                      opacity: 0.75,
                      lineWidth: 6.5,
                    },
                    variation: {
                      key: "v",
                      color: "#9b59b6",
                      opacity: 0.8,
                      lineWidth: 10,
                    },
                  } as unknown as DrawBrushes,
                  onChange: (shapes) => {
                    setShapes(shapes);
                  },
                }}
              />
            </Box>
          </Group>
          <BoardBar
            name={bottomPlayer}
            rating={orientation === "white" ? headers.white_elo : headers.black_elo}
            onNameClick={() => {
              if (orientation === "white") {
                setWhiteFideOpen(true);
              } else {
                setBlackFideOpen(true);
              }
            }}
            height={BAR_HEIGHT}
          >
            {error && (
              <Text ta="center" c="red">
                {t(chessopsError(error))}
              </Text>
            )}

            {moveInput && <MoveInput currentNode={currentNode} />}

            <ShowMaterial fen={currentNode.fen} color={orientation} mode={materialDisplay} />
            {hasClock && (
              <Clock color={orientation} turn={turn} whiteTime={whiteTime} blackTime={blackTime} />
            )}
          </BoardBar>
        </Box>
      </Box>
      <FideInfo opened={whiteFideOpen} setOpened={setWhiteFideOpen} name={headers.white} />
      <FideInfo opened={blackFideOpen} setOpened={setBlackFideOpen} name={headers.black} />
    </>
  );
}

export default memo(Board);
