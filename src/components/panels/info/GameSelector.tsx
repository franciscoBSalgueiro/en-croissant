import {
  DragDropContext,
  Draggable,
  type DraggableProvided,
  Droppable,
  type DropResult,
} from "@hello-pangea/dnd";
import { ActionIcon, Box, Group, ScrollArea, Text } from "@mantine/core";
import { mergeRefs, useToggle } from "@mantine/hooks";
import { IconX } from "@tabler/icons-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import cx from "clsx";
import { useAtomValue } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";
import { commands } from "@/bindings";
import ConfirmModal from "@/components/common/ConfirmModal";
import { fontSizeAtom } from "@/state/atoms";
import { parsePGN } from "@/utils/chess";
import { formatNumber } from "@/utils/format";
import { movedIndex } from "@/utils/misc";
import { getGameName } from "@/utils/treeReducer";
import { unwrap } from "@/utils/unwrap";
import classes from "./GameSelector.module.css";

export default function GameSelector({
  games,
  setGames,
  setPage,
  total,
  path,
  activePage,
  deleteGame,
  moveGame,
}: {
  games: Map<number, string>;
  setGames: React.Dispatch<React.SetStateAction<Map<number, string>>>;
  setPage: (v: number) => void;
  total: number;
  path: string;
  activePage: number;
  deleteGame?: (index: number) => void;
  moveGame?: (from: number, to: number) => Promise<void>;
}) {
  function isRowLoaded(index: number) {
    return games.has(index);
  }

  const loadMoreRows = useCallback(
    async (startIndex: number, stopIndex: number) => {
      const data = unwrap(await commands.readGames(path, startIndex, stopIndex));
      const entries = (
        await Promise.all(
          data.map(async (game, index) => {
            try {
              const { headers } = await parsePGN(game);
              return [startIndex + index, getGameName(headers)] as const;
            } catch {
              return null;
            }
          }),
        )
      ).filter((entry) => entry !== null);
      setGames((prev) => {
        const newGames = new Map(prev);
        for (const [index, name] of entries) {
          newGames.set(index, name);
        }
        return newGames;
      });
    },
    [path, setGames],
  );

  const fontSize = useAtomValue(fontSizeAtom);

  const parentRef = useRef<HTMLDivElement>(null);
  const rowVirtualizer = useVirtualizer({
    count: total,
    estimateSize: () => 30 * (fontSize / 100),
    getScrollElement: () => parentRef.current!,
  });

  useEffect(() => {
    if (games.size === 0) {
      loadMoreRows(0, 10);
    }
    const items = rowVirtualizer.getVirtualItems();
    if (items.some((item) => !isRowLoaded(item.index))) {
      loadMoreRows(items[0].index, items[items.length - 1].index);
    }
  }, [games.size, loadMoreRows, rowVirtualizer.getVirtualItems()]);

  // One move at a time: moves rewrite the same file.
  const [moving, setMoving] = useState(false);

  async function onDragEnd({ source, destination }: DropResult) {
    if (!moveGame || !destination || source.index === destination.index) {
      return;
    }
    const from = source.index;
    const to = destination.index;
    // Reorder the loaded names right away, so the row doesn't jump back while
    // the file is rewritten.
    setGames(
      (prev) => new Map(Array.from(prev, ([index, name]) => [movedIndex(index, from, to), name])),
    );
    setMoving(true);
    try {
      await moveGame(from, to);
    } catch {
      // The file is the source of truth: reload the names from it.
      setGames(new Map());
    } finally {
      setMoving(false);
    }
  }

  return (
    <DragDropContext onDragEnd={onDragEnd}>
      <Droppable
        droppableId="games"
        mode="virtual"
        renderClone={(provided, snapshot, rubric) => (
          <GameRow
            provided={provided}
            isDragging={snapshot.isDragging}
            index={rubric.source.index}
            game={games.get(rubric.source.index)}
            setGames={setGames}
            setPage={setPage}
            deleteGame={deleteGame}
            activePage={activePage}
            path={path}
            total={total}
          />
        )}
      >
        {(droppableProvided) => (
          <ScrollArea
            viewportRef={mergeRefs(parentRef, droppableProvided.innerRef)}
            viewportProps={droppableProvided.droppableProps as React.ComponentProps<"div">}
            h="100%"
          >
            <Box
              style={{
                height: rowVirtualizer.getTotalSize(),
                width: "100%",
                position: "relative",
              }}
            >
              {rowVirtualizer.getVirtualItems().map((virtualRow) => (
                <Draggable
                  key={virtualRow.index}
                  draggableId={String(virtualRow.index)}
                  index={virtualRow.index}
                  isDragDisabled={!moveGame || moving}
                >
                  {(provided) => (
                    <GameRow
                      provided={provided}
                      index={virtualRow.index}
                      game={games.get(virtualRow.index)}
                      setGames={setGames}
                      setPage={setPage}
                      deleteGame={deleteGame}
                      activePage={activePage}
                      path={path}
                      total={total}
                      style={{
                        position: "absolute",
                        // `top` instead of a transform, which is used to
                        // animate the rows while dragging.
                        top: virtualRow.start,
                        left: 0,
                        width: "100%",
                        height: virtualRow.size,
                      }}
                    />
                  )}
                </Draggable>
              ))}
            </Box>
          </ScrollArea>
        )}
      </Droppable>
    </DragDropContext>
  );
}

function GameRow({
  style,
  index,
  game,
  setPage,
  activePage,
  deleteGame,
  provided,
  isDragging,
}: {
  style?: React.CSSProperties;
  index: number;
  game: string | undefined;
  setGames: (v: Map<number, string>) => void;
  setPage: (v: number) => void;
  path: string;
  total: number;
  activePage: number;
  deleteGame?: (indxe: number) => void;
  provided?: DraggableProvided;
  isDragging?: boolean;
}) {
  const [deleteModal, toggleDelete] = useToggle();

  return (
    <>
      {deleteGame && (
        <ConfirmModal
          title={"Remove game"}
          description={"Are you sure you want to remove this game?"}
          opened={deleteModal}
          onClose={toggleDelete}
          onConfirm={() => {
            deleteGame(index);
            toggleDelete();
          }}
        />
      )}
      <Group
        ref={provided?.innerRef}
        {...provided?.draggableProps}
        {...provided?.dragHandleProps}
        style={{ ...style, ...provided?.draggableProps.style }}
        justify="space-between"
        wrap="nowrap"
        gap="xs"
        className={cx(classes.row, {
          [classes.active]: index === activePage,
          [classes.dragging]: isDragging,
        })}
        onClick={() => {
          setPage(index);
        }}
      >
        <Text fz="xs" className={classes.index}>
          {formatNumber(index + 1)}
        </Text>
        <Text fz="sm" truncate flex={1} lh="sm">
          {game || "..."}
        </Text>
        {deleteGame && (
          <ActionIcon
            onClick={(e) => {
              e.stopPropagation();
              toggleDelete();
            }}
            variant="subtle"
            color="red"
            size="xs"
            mr="xs"
            className={classes.deleteBtn}
          >
            <IconX size={12} />
          </ActionIcon>
        )}
      </Group>
    </>
  );
}
