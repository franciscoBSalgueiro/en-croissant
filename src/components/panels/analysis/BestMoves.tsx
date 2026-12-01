import type { DraggableProvidedDragHandleProps } from "@hello-pangea/dnd";
import {
  Accordion,
  Box,
  Code,
  Collapse,
  Group,
  Progress,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import { useMantineTheme } from "@mantine/core";
import { useToggle } from "@mantine/hooks";
import { useAtom, useAtomValue } from "jotai";
import { memo, startTransition, useDeferredValue, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { BestMoves } from "@/bindings";
import {
  activeTabAtom,
  currentDetachedEngineAtom,
  currentThreatAtom,
  engineMovesFamily,
  engineProgressFamily,
} from "@/state/atoms";
import type { Engine } from "@/utils/engines";
import { formatNodes } from "@/utils/format";
import { formatScore } from "@/utils/score";
import { arrowColors } from "../../boards/evalArrows";
import classes from "./BestMoves.module.css";
import EngineSettingsForm from "./EngineSettingsForm";
import { BestMovesTable } from "./BestMovesTable";
import { BestMovesActions, engineColor, PlayPauseButton } from "./BestMovesToolbar";
import { useEngineSettings } from "./useEngineSettings";
import { usePositionAnalysis } from "./usePositionAnalysis";

interface BestMovesProps {
  id: number;
  engine: Engine;
  fen: string;
  moves: string[];
  halfMoves: number;
  dragHandleProps?: DraggableProvidedDragHandleProps | null;
  orientation: "white" | "black";
}

function BestMovesComponent({
  id,
  engine,
  fen,
  moves,
  halfMoves,
  dragHandleProps,
  orientation,
}: BestMovesProps) {
  const activeTab = useAtomValue(activeTabAtom);
  const ev = useAtomValue(engineMovesFamily({ engine: engine.id, tab: activeTab! }));
  const progress = useAtomValue(engineProgressFamily({ engine: engine.id, tab: activeTab! }));
  const { settings, setSettings } = useEngineSettings(engine);

  const [settingsOn, toggleSettingsOn] = useToggle();
  const [threat, setThreat] = useAtom(currentThreatAtom);
  const [detachedEngineId, setDetachedEngineId] = useAtom(currentDetachedEngineAtom);
  const isDetached = detachedEngineId === engine.id;
  const theme = useMantineTheme();
  const color = engineColor(id, arrowColors, theme.primaryColor);

  const analysis = usePositionAnalysis(fen, moves, threat);
  const { isGameOver, effectiveThreat, finalFen } = analysis;

  const engineVariations = useDeferredValue(
    useMemo(
      () => ev.get(`${analysis.searchingFen}:${analysis.searchingMoves.join(",")}`),
      [ev, analysis.searchingFen, analysis.searchingMoves],
    ),
  );

  return (
    <>
      <Box className={classes.row}>
        <Stack gap={0} py="1rem">
          <PlayPauseButton
            color={color}
            enabled={settings.enabled}
            onToggle={() => setSettings((prev) => ({ ...prev, enabled: !prev.enabled }))}
          />
        </Stack>
        <Accordion.Control>
          <EngineTop
            name={engine.name}
            engineVariations={engineVariations}
            isGameOver={isGameOver}
            enabled={settings.enabled}
            progress={progress}
            error={analysis.error}
          />
        </Accordion.Control>
        <BestMovesActions
          threat={threat}
          isDetached={isDetached}
          onToggleThreat={() => setThreat(!threat)}
          onToggleDetached={() =>
            startTransition(() => setDetachedEngineId(isDetached ? null : engine.id))
          }
          onToggleSettings={toggleSettingsOn}
          dragHandleProps={dragHandleProps}
        />
      </Box>

      <Collapse expanded={settingsOn} px={30} pb={15}>
        <EngineSettingsForm
          engine={engine}
          settings={settings}
          setSettings={setSettings}
          color={color}
          remote={engine.type !== "local"}
        />
      </Collapse>

      <Progress
        value={isGameOver ? 0 : progress}
        animated={progress < 100 && settings.enabled && !isGameOver}
        size="xs"
        striped={progress < 100 && !settings.enabled}
        color={color}
      />
      <Accordion.Panel pos="relative">
        <BestMovesTable
          error={analysis.error}
          isGameOver={isGameOver}
          engineVariations={engineVariations}
          enabled={settings.enabled}
          multiPv={multiPvCount(settings.settings)}
          finalFen={finalFen}
          effectiveThreat={effectiveThreat}
          halfMoves={halfMoves}
          orientation={orientation}
          engineName={engine.name}
        />
      </Accordion.Panel>
    </>
  );
}

function multiPvCount(items: { name: string; value: string | number | boolean | null }[]) {
  const value = items.find((s) => s.name === "MultiPV")?.value ?? 1;
  const count = typeof value === "number" ? value : Number(value);
  return Number.isFinite(count) && count > 0 ? count : 1;
}

function EngineTop({
  name,
  engineVariations,
  isGameOver,
  enabled,
  progress,
  error,
}: {
  name: string;
  engineVariations: BestMoves[] | undefined;
  isGameOver: boolean;
  enabled: boolean;
  progress: number;
  error: ReturnType<typeof usePositionAnalysis>["error"];
}) {
  const best = engineVariations?.[0];

  return (
    <Group justify="space-between" wrap="nowrap">
      <Group align="center" wrap="nowrap">
        <Text fw="bold" fz="lg" lineClamp={1}>
          {name}
        </Text>
        <EngineStatus
          enabled={enabled}
          isGameOver={isGameOver}
          hasError={Boolean(error)}
          hasVariations={Boolean(engineVariations)}
          best={best}
          progress={progress}
        />
      </Group>
      <Group gap="lg" wrap="nowrap">
        {!isGameOver && best && <EngineStats best={best} />}
      </Group>
    </Group>
  );
}

function EngineStatus({
  enabled,
  isGameOver,
  hasError,
  hasVariations,
  best,
  progress,
}: {
  enabled: boolean;
  isGameOver: boolean;
  hasError: boolean;
  hasVariations: boolean;
  best: BestMoves | undefined;
  progress: number;
}) {
  const { t } = useTranslation();

  if (!enabled || isGameOver || hasError) return null;

  if (!hasVariations) {
    return <Code fz="xs">{t("Common.Loading")}</Code>;
  }

  if (progress >= 100 || !best) return null;

  return (
    <Tooltip label={t("Board.Analysis.EngineSpeedHint")}>
      <Code fz="xs">{formatNodes(best.nps, 1)}n/s</Code>
    </Tooltip>
  );
}

function EngineStats({ best }: { best: BestMoves }) {
  return (
    <>
      <EngineStat label="Eval" value={formatScore(best.score.value, 1) ?? 0} />
      <EngineStat label="Depth" value={best.depth} />
      <EngineStat label="Nodes" value={formatNodes(best.nodes, 2)} />
    </>
  );
}

function EngineStat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Stack align="center" gap={0}>
      <Text size="0.7rem" tt="uppercase" fw={700} className={classes.subtitle}>
        {label}
      </Text>
      <Text fw="bold" fz="md">
        {value}
      </Text>
    </Stack>
  );
}

export default memo(BestMovesComponent, (prev, next) => {
  return (
    prev.id === next.id &&
    prev.engine === next.engine &&
    prev.fen === next.fen &&
    equalMoves(prev.moves, next.moves) &&
    prev.halfMoves === next.halfMoves &&
    prev.orientation === next.orientation
  );
});

function equalMoves(a: string[], b: string[]) {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((move, index) => move === b[index]);
}
