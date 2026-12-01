import type { DraggableProvidedDragHandleProps } from "@hello-pangea/dnd";
import { ActionIcon, Tooltip } from "@mantine/core";
import {
  IconGripVertical,
  IconPinned,
  IconPinnedOff,
  IconPlayerPause,
  IconPlayerPlay,
  IconSettings,
  IconTargetArrow,
} from "@tabler/icons-react";
import { startTransition } from "react";
import classes from "./BestMovesToolbar.module.css";

export function PlayPauseButton({
  color,
  enabled,
  onToggle,
}: {
  color: string;
  enabled: boolean;
  onToggle: () => void;
}) {
  return (
    <ActionIcon
      size="md"
      variant={enabled ? "filled" : "transparent"}
      color={color}
      onClick={onToggle}
      ml={12}
    >
      {enabled ? <IconPlayerPause size="1rem" /> : <IconPlayerPlay size="1rem" />}
    </ActionIcon>
  );
}

export function BestMovesActions({
  threat,
  isDetached,
  onToggleThreat,
  onToggleDetached,
  onToggleSettings,
  dragHandleProps,
}: {
  threat: boolean;
  isDetached: boolean;
  onToggleThreat: () => void;
  onToggleDetached: () => void;
  onToggleSettings: () => void;
  dragHandleProps?: DraggableProvidedDragHandleProps | null;
}) {
  return (
    <ActionIcon.Group>
      <Tooltip label="Check the opponent's threat">
        <ActionIcon size="lg" onClick={onToggleThreat} variant="transparent" mt="auto" mb="auto">
          <IconTargetArrow color={threat ? "red" : undefined} size="1rem" />
        </ActionIcon>
      </Tooltip>
      <PinButton isDetached={isDetached} onToggle={onToggleDetached} />
      <ActionIcon size="lg" onClick={onToggleSettings} mt="auto" mb="auto">
        <IconSettings size="1rem" />
      </ActionIcon>
      <DragHandle dragHandleProps={dragHandleProps} />
    </ActionIcon.Group>
  );
}

function PinButton({ isDetached, onToggle }: { isDetached: boolean; onToggle: () => void }) {
  return (
    <Tooltip label={isDetached ? "Unpin from notation" : "Pin above notation"}>
      <ActionIcon
        size="lg"
        onClick={() => startTransition(onToggle)}
        variant={isDetached ? "light" : "transparent"}
        mt="auto"
        mb="auto"
      >
        {isDetached ? <IconPinnedOff size="1rem" /> : <IconPinned size="1rem" />}
      </ActionIcon>
    </Tooltip>
  );
}

function DragHandle({
  dragHandleProps,
}: {
  dragHandleProps?: DraggableProvidedDragHandleProps | null;
}) {
  return (
    <ActionIcon
      size="lg"
      mr={8}
      mt="auto"
      mb="auto"
      className={classes.dragHandle}
      {...(dragHandleProps ?? {})}
    >
      <IconGripVertical size="1rem" />
    </ActionIcon>
  );
}

export function engineColor(id: number, colors: { strong: string }[], fallback: string) {
  return id < 4 ? colors[id].strong : fallback;
}
