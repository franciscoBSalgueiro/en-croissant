import {
  ActionIcon,
  Box,
  Divider,
  Group,
  Overlay,
  Paper,
  ScrollArea,
  Stack,
  Table,
  Text,
  Tooltip,
} from "@mantine/core";
import { useColorScheme } from "@mantine/hooks";
import {
  IconArrowRight,
  IconArrowsSplit,
  IconArticle,
  IconArticleOff,
  IconEye,
  IconEyeOff,
  IconLayoutList,
  IconList,
  IconMinus,
  IconPlus,
} from "@tabler/icons-react";
import { INITIAL_FEN } from "chessops/fen";
import equal from "fast-deep-equal";
import { useAtom, useAtomValue } from "jotai";
import React, { memo, useContext, useEffect, useRef, useState } from "react";
import { useHotkeys } from "react-hotkeys-hook";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";
import Comment from "@/components/common/Comment";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import {
  currentInvisibleAtom,
  currentShowCommentsAtom,
  currentShowVariationsAtom,
  moveNotationTypeAtom,
  tableViewAtom,
} from "@/state/atoms";
import { keyMapAtom } from "@/state/keybinds";
import { formatScore } from "@/utils/score";
import { getNodeAtPath, type TreeNode } from "@/utils/treeReducer";
import CompleteMoveCell from "./CompleteMoveCell";
import styles from "./GameNotation.module.css";
import OpeningName from "./OpeningName";
import { makeLan } from "@/utils/chess";

function GameNotation({ topBar, controls }: { topBar?: boolean; controls?: React.ReactNode }) {
  const store = useContext(TreeStateContext)!;
  const currentFen = useStore(store, (s) => s.currentNode().fen);
  const copyPgn = useStore(store, (s) => s.copyPgn);
  const headers = useStore(store, (s) => s.headers);
  const rootComment = useStore(store, (s) => s.root.comment);

  const viewport = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (viewport.current) {
      if (currentFen === INITIAL_FEN) {
        viewport.current.scrollTo({ top: 0, behavior: "auto" });
      } else if (targetRef.current) {
        const viewportEl = viewport.current;
        const targetEl = targetRef.current;
        const viewportRect = viewportEl.getBoundingClientRect();
        const targetRect = targetEl.getBoundingClientRect();
        const offsetInViewport = targetRect.top - viewportRect.top + viewportEl.scrollTop;
        viewportEl.scrollTo({
          top: offsetInViewport - 65,
          behavior: "auto",
        });
      }
    }
  }, [currentFen]);

  const [invisibleValue, setInvisible] = useAtom(currentInvisibleAtom);
  const invisible = topBar && invisibleValue;
  const showVariations = useAtomValue(currentShowVariationsAtom);
  const showComments = useAtomValue(currentShowCommentsAtom);
  const [tableView, setTableView] = useAtom(tableViewAtom);
  const colorScheme = useColorScheme();

  const keyMap = useAtomValue(keyMapAtom);
  useHotkeys(keyMap.TOGGLE_BLUR.keys, () => setInvisible((v) => !v));
  useHotkeys(keyMap.COPY_PGN.keys, () => copyPgn());

  return (
    <Paper withBorder flex={1} style={{ position: "relative", overflow: "hidden" }}>
      <Group h="100%" wrap="nowrap" align="stretch" gap={0}>
        {controls && (
          <>
            <ScrollArea type="never" py="md" mx="xs" style={{ flexShrink: 0 }}>
              {controls}
            </ScrollArea>
            <Divider orientation="vertical" />
          </>
        )}
        <Stack h="100%" gap={0} style={{ flex: 1, minWidth: 0 }}>
          {topBar && <NotationHeader />}
          <ScrollArea flex={1} offsetScrollbars scrollbars="y" viewportRef={viewport}>
            <Stack gap="xs">
              <Box>
                {invisible && (
                  <Overlay
                    backgroundOpacity={0.6}
                    color={colorScheme === "dark" ? "#1a1b1e" : undefined}
                    blur={8}
                    zIndex={2}
                  />
                )}
                {showComments && rootComment && (
                  <Box p="sm" fz="sm">
                    <Comment comment={rootComment} />
                  </Box>
                )}
                {tableView ? (
                  <TableNotation targetRef={targetRef} />
                ) : (
                  <Box pt="md" px="sm">
                    <RenderVariationTree targetRef={targetRef} nodePath={[]} depth={0} first />
                  </Box>
                )}
              </Box>
              <Box pb="md">
                {headers.result !== "*" && (
                  <Text ta="center">
                    {headers.result}
                    <br />
                    <Text span fs="italic">
                      {headers.result === "1/2-1/2"
                        ? "Draw"
                        : headers.result === "1-0"
                          ? "White wins"
                          : "Black wins"}
                    </Text>
                  </Text>
                )}
              </Box>
            </Stack>
          </ScrollArea>
        </Stack>
      </Group>
    </Paper>
  );
}

function NotationHeader() {
  const { t } = useTranslation();
  const [invisible, setInvisible] = useAtom(currentInvisibleAtom);
  const [showComments, setShowComments] = useAtom(currentShowCommentsAtom);
  const [showVariations, setShowVariations] = useAtom(currentShowVariationsAtom);
  const [tableView, setTableView] = useAtom(tableViewAtom);
  return (
    <Stack gap="xs" pt="xs">
      <Group justify="space-between" px="sm">
        <OpeningName />
        <Group gap="sm">
          <Tooltip label={invisible ? t("Notation.ShowMoves") : t("Notation.HideMoves")}>
            <ActionIcon onClick={() => setInvisible((v) => !v)}>
              {invisible ? <IconEyeOff size="1rem" /> : <IconEye size="1rem" />}
            </ActionIcon>
          </Tooltip>
          <Tooltip label={tableView ? t("Notation.NormalView") : t("Notation.TableView")}>
            <ActionIcon onClick={() => setTableView((v) => !v)}>
              {tableView ? <IconList size="1rem" /> : <IconLayoutList size="1rem" />}
            </ActionIcon>
          </Tooltip>
          <Tooltip label={showComments ? t("Notation.HideComments") : t("Notation.ShowComments")}>
            <ActionIcon onClick={() => setShowComments((v) => !v)}>
              {showComments ? <IconArticle size="1rem" /> : <IconArticleOff size="1rem" />}
            </ActionIcon>
          </Tooltip>
          <Tooltip
            label={showVariations ? t("Notation.HideVariations") : t("Notation.ShowVariations")}
          >
            <ActionIcon onClick={() => setShowVariations((v) => !v)}>
              {showVariations ? <IconArrowsSplit size="1rem" /> : <IconArrowRight size="1rem" />}
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>
      <Divider />
    </Stack>
  );
}

const RenderVariationTree = memo(
  function RenderVariationTree({
    nodePath,
    depth,
    first,
    targetRef,
  }: {
    nodePath: number[];
    depth: number;
    first?: boolean;
    targetRef: React.RefObject<HTMLSpanElement | null>;
  }) {
    const store = useContext(TreeStateContext)!;
    const showVariations = useAtomValue(currentShowVariationsAtom);
    const showComments = useAtomValue(currentShowCommentsAtom);
    const node = useStore(store, (s) => getNodeAtPath(s.root, nodePath));
    const variations = node.children;
    const moveNotationType = useAtomValue(moveNotationTypeAtom);

    const variationNodes = showVariations
      ? variations.slice(1).map((variation, idx) => {
          const variationIndex = idx + 1;
          const newPath = [...nodePath, variationIndex];
          return (
            <React.Fragment key={variation.fen}>
              <CompleteMoveCell
                targetRef={targetRef}
                annotations={variation.annotations}
                comment={variation.comment}
                halfMoves={variation.halfMoves}
                move={moveNotationType === "lan" ? makeLan(variation) : variation.san}
                fen={variation.fen}
                movePath={newPath}
                showComments={showComments}
                first
              />
              <RenderVariationTree targetRef={targetRef} nodePath={newPath} depth={depth + 2} />
            </React.Fragment>
          );
        })
      : [];

    const mainLinePath = [...nodePath, 0];
    return (
      <>
        {variations.length > 0 && (
          <CompleteMoveCell
            targetRef={targetRef}
            annotations={variations[0].annotations}
            comment={variations[0].comment}
            halfMoves={variations[0].halfMoves}
            move={moveNotationType === "lan" ? makeLan(variations[0]) : variations[0].san}
            fen={variations[0].fen}
            movePath={mainLinePath}
            showComments={showComments}
            first={first}
          />
        )}

        <VariationCell moveNodes={variationNodes} />

        {node.children.length > 0 && (
          <RenderVariationTree targetRef={targetRef} nodePath={mainLinePath} depth={depth + 1} />
        )}
      </>
    );
  },
  (prev, next) => {
    return (
      equal(prev.nodePath, next.nodePath) && prev.depth === next.depth && prev.first === next.first
    );
  },
);

type RowItem = {
  type: "row";
  moveNumber: number;
  white: TreeNode | null;
  whitePath: number[];
  black: TreeNode | null;
  blackPath: number[];
  splitRow?: boolean;
};
type VariationItem = {
  type: "variations";
  variations: TreeNode[];
  parentPath: number[];
};
type CommentItem = {
  type: "comment";
  comment: string;
};
type Segment = RowItem | VariationItem | CommentItem;

type TraversalStep = {
  segments: Segment[];
  next: TreeNode;
  nextPath: number[];
};

type NotationOptions = { showVariations: boolean; showComments: boolean };

function rowItem(
  moveNumber: number,
  white: TreeNode | null,
  whitePath: number[],
  black: TreeNode | null,
  blackPath: number[],
  splitRow?: boolean,
): RowItem {
  return { type: "row", moveNumber, white, whitePath, black, blackPath, splitRow };
}

function pushComment(segments: Segment[], include: boolean, comment: string) {
  if (include) segments.push({ type: "comment", comment });
}

function pushVariations(
  segments: Segment[],
  include: boolean,
  variations: TreeNode[],
  childPath: number[],
) {
  if (include) {
    segments.push({ type: "variations", variations, parentPath: childPath.slice(0, -1) });
  }
}

function findBlackMove(
  child: TreeNode,
  childPath: number[],
): { node: TreeNode; path: number[] } | null {
  if (child.children.length === 0) return null;
  const blackChild = child.children[0];
  if (blackChild.halfMoves % 2 !== 0) return null;
  return { node: blackChild, path: [...childPath, 0] };
}

function buildBlackStep(
  current: TreeNode,
  child: TreeNode,
  childPath: number[],
  options: NotationOptions,
): TraversalStep {
  const moveNum = Math.ceil(child.halfMoves / 2);
  const variations = current.children.slice(1);
  const hasVars = options.showVariations && variations.length > 0;
  const hasComment = options.showComments && !!child.comment;

  const segments: Segment[] = [rowItem(moveNum, null, [], child, childPath)];
  pushComment(segments, hasComment, child.comment);
  pushVariations(segments, hasVars, variations, childPath);

  return { segments, next: child, nextPath: childPath };
}

function pushBlackMoveSegments(
  segments: Segment[],
  moveNum: number,
  black: { node: TreeNode; path: number[] },
  variations: TreeNode[],
  options: NotationOptions,
) {
  const hasVars = options.showVariations && variations.length > 0;
  const hasComment = options.showComments && !!black.node.comment;

  segments.push(rowItem(moveNum, null, [], black.node, black.path));
  pushComment(segments, hasComment, black.node.comment);
  pushVariations(segments, hasVars, variations, black.path);
}

function buildWhiteStep(
  current: TreeNode,
  child: TreeNode,
  childPath: number[],
  options: NotationOptions,
): TraversalStep {
  const moveNum = Math.ceil(child.halfMoves / 2);
  const whiteVariations = current.children.slice(1);
  const hasWhiteVars = options.showVariations && whiteVariations.length > 0;
  const hasWhiteComment = options.showComments && !!child.comment;

  const black = findBlackMove(child, childPath);
  const blackVariations = black ? child.children.slice(1) : [];
  const splitWhite = hasWhiteVars || hasWhiteComment;

  const segments: Segment[] = [];

  if (splitWhite) {
    segments.push(rowItem(moveNum, child, childPath, null, [], !!black));
    pushComment(segments, hasWhiteComment, child.comment);
    pushVariations(segments, hasWhiteVars, whiteVariations, childPath);
    if (!black) {
      return { segments, next: child, nextPath: childPath };
    }
    pushBlackMoveSegments(segments, moveNum, black, blackVariations, options);
    return { segments, next: black.node, nextPath: black.path };
  }

  segments.push(rowItem(moveNum, child, childPath, black?.node ?? null, black?.path ?? []));
  if (!black) {
    return { segments, next: child, nextPath: childPath };
  }
  pushComment(segments, options.showComments && !!black.node.comment, black.node.comment);
  pushVariations(
    segments,
    options.showVariations && blackVariations.length > 0,
    blackVariations,
    black.path,
  );
  return { segments, next: black.node, nextPath: black.path };
}

function buildNotationSegments(root: TreeNode, options: NotationOptions): Segment[] {
  const segments: Segment[] = [];
  let current: TreeNode = root;
  let path: number[] = [];

  while (current.children.length > 0) {
    const child = current.children[0];
    const childPath = [...path, 0];
    const step =
      child.halfMoves % 2 === 1
        ? buildWhiteStep(current, child, childPath, options)
        : buildBlackStep(current, child, childPath, options);

    segments.push(...step.segments);
    current = step.next;
    path = step.nextPath;
  }

  return segments;
}

const TableNotation = memo(function TableNotation({
  targetRef,
}: {
  targetRef: React.RefObject<HTMLSpanElement | null>;
}) {
  const store = useContext(TreeStateContext)!;
  const showVariations = useAtomValue(currentShowVariationsAtom);
  const showComments = useAtomValue(currentShowCommentsAtom);
  const root = useStore(store, (s) => s.root);
  const moveNotationType = useAtomValue(moveNotationTypeAtom);

  const segments = buildNotationSegments(root, { showVariations, showComments });

  return (
    <Table layout="fixed">
      <Table.Tbody>
        {segments.map((seg, idx) => {
          if (seg.type === "comment") {
            return (
              <tr key={`comment-${idx}`}>
                <td colSpan={3}>
                  <Box pl="sm" pt="xs">
                    <Comment comment={seg.comment} />
                  </Box>
                </td>
              </tr>
            );
          }

          if (seg.type === "variations") {
            return (
              <tr key={`var-${idx}`}>
                <td colSpan={3}>
                  <Box pl="sm" pt="xs">
                    {seg.variations.map((variation, vIdx) => {
                      const variationPath = [...seg.parentPath, vIdx + 1];
                      return (
                        <Box key={variation.fen} className={styles.variationBorder} mb={4}>
                          <CompleteMoveCell
                            targetRef={targetRef}
                            annotations={variation.annotations}
                            comment={variation.comment}
                            halfMoves={variation.halfMoves}
                            move={moveNotationType === "lan" ? makeLan(variation) : variation.san}
                            fen={variation.fen}
                            movePath={variationPath}
                            showComments={showComments}
                            first
                          />
                          <RenderVariationTree
                            targetRef={targetRef}
                            nodePath={variationPath}
                            depth={1}
                          />
                        </Box>
                      );
                    })}
                  </Box>
                </td>
              </tr>
            );
          }

          return (
            <RowSegment
              key={`row-${idx}`}
              targetRef={targetRef}
              moveNumber={seg.moveNumber}
              whitePathStr={seg.whitePath.join(",")}
              blackPathStr={seg.blackPath.join(",")}
            />
          );
        })}
      </Table.Tbody>
    </Table>
  );
});

function RowSegment({
  moveNumber,
  whitePathStr,
  blackPathStr,
  splitRow,
  targetRef,
}: {
  moveNumber: number;
  whitePathStr: string;
  blackPathStr: string;
  splitRow?: boolean;
  targetRef: React.RefObject<HTMLSpanElement | null>;
}) {
  const store = useContext(TreeStateContext)!;
  const showComments = useAtomValue(currentShowCommentsAtom);
  const whitePath = whitePathStr ? whitePathStr.split(",").map(Number) : [];
  const white = useStore(store, (s) => s.getNode(whitePath));
  const blackPath = blackPathStr ? blackPathStr.split(",").map(Number) : [];
  const black = useStore(store, (s) => s.getNode(blackPath));
  const moveNotationType = useAtomValue(moveNotationTypeAtom);
  return (
    <Table.Tr>
      <Table.Td className={styles.moveTableMoveNumber}>{moveNumber}</Table.Td>
      <Table.Td className={styles.moveTableCell}>
        {white ? (
          <CompleteMoveCell
            targetRef={targetRef}
            annotations={white.annotations}
            comment={white.comment}
            halfMoves={white.halfMoves}
            move={moveNotationType === "lan" ? makeLan(white) : white.san}
            fen={white.fen}
            movePath={whitePath}
            showComments={showComments}
            tableLayout
            scoreText={showComments && white.score ? formatScore(white.score.value, 1) : undefined}
          />
        ) : (
          <Text c="dimmed" style={{ padding: "5px 8px" }}>
            ...
          </Text>
        )}
      </Table.Td>
      <Table.Td className={styles.moveTableCell}>
        {black ? (
          <CompleteMoveCell
            targetRef={targetRef}
            annotations={black.annotations}
            comment={black.comment}
            halfMoves={black.halfMoves}
            move={moveNotationType === "lan" ? makeLan(black) : black.san}
            fen={black.fen}
            movePath={blackPath}
            showComments={showComments}
            tableLayout
            scoreText={showComments && black.score ? formatScore(black.score.value, 1) : undefined}
          />
        ) : splitRow ? (
          <Text c="dimmed" style={{ padding: "5px 8px" }}>
            ...
          </Text>
        ) : null}
      </Table.Td>
    </Table.Tr>
  );
}

function VariationCell({ moveNodes }: { moveNodes: React.ReactNode[] }) {
  const [expanded, setExpanded] = useState(true);
  if (moveNodes.length === 0) return null;
  return (
    <Box className={styles.variationBorder}>
      <ActionIcon size="xs" onClick={() => setExpanded((v) => !v)}>
        {expanded ? <IconMinus size="0.5rem" /> : <IconPlus size="0.5rem" />}
      </ActionIcon>
      {expanded &&
        moveNodes.map((node, i) => (
          <Box key={i} className={styles.lineBeforeVariation}>
            {node}
          </Box>
        ))}
    </Box>
  );
}

export default memo(GameNotation);
