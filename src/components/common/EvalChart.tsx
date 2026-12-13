import { AreaChart } from "@mantine/charts";
import {
  Group,
  Box,
  Center,
  Loader,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  useMantineTheme,
} from "@mantine/core";
import equal from "fast-deep-equal";
import { useAtom } from "jotai";
import { useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { DefaultZIndexes, usePlotArea, useXAxisScale, ZIndexLayer } from "recharts";
import type { CategoricalChartFunc } from "recharts/types/chart/types";
import { useStore } from "zustand";
import { reportTypeAtom } from "@/state/atoms";
import { ANNOTATION_INFO, isBasicAnnotation } from "@/utils/annotation";
import { positionFromFen } from "@/utils/chessops";
import { skipWhile, takeWhile } from "@/utils/misc";
import { getGamePhases } from "@/utils/phase";
import { formatScore } from "@/utils/score";
import { getChartEvaluation } from "./evalChartScore";
import { type ListNode, type TreeNode, treeIteratorMainLine } from "@/utils/treeReducer";
import classes from "./EvalChart.module.css";
import { TreeStateContext } from "./TreeStateContext";

interface EvalChartProps {
  isAnalysing: boolean;
}

type DataPoint = {
  name: string;
  cpText: string;
  wdlText: string;
  yValue: number | null;
  movePath: number[];
  color: string;
  annotation?: string;
  isolated?: boolean;
  White: number | null;
  Draw: number | null;
  Black: number | null;
};

function EvalChart(props: EvalChartProps) {
  const { t } = useTranslation();

  const store = useContext(TreeStateContext)!;
  const root = useStore(store, (s) => s.root);
  const position = useStore(store, (s) => s.position);
  const goToMove = useStore(store, (s) => s.goToMove);
  const theme = useMantineTheme();

  function getEvalText(node: TreeNode, type: "cp" | "wdl"): string {
    if (node.score?.value.type === "mate" && node.score.value.value === 0) {
      const [pos] = positionFromFen(node.fen);
      if (pos?.isCheckmate()) return t("Common.Checkmate");
    }
    if (node.score) {
      if (type === "cp") {
        return `${t("Board.Analysis.Advantage")}: ${formatScore(node.score.value)}`;
      }
      if (type === "wdl" && node.score.wdl) {
        return `${t("Common.WHITE")}: ${node.score.wdl[0] / 10}%
         ${t("Board.Analysis.Tablebase.Draw")}: ${node.score.wdl[1] / 10}%
         ${t("Common.BLACK")}: ${node.score.wdl[2] / 10}%`;
      }
    }
    if (node.children.length === 0) {
      const [pos] = positionFromFen(node.fen);
      if (pos) {
        if (pos.isCheckmate()) return t("Common.Checkmate");
        if (pos.isStalemate()) return t("Common.Stalemate");
      }
    }
    return t("Board.Analysis.NotAnalysed");
  }

  const nodes = useMemo(() => {
    const allNodes = treeIteratorMainLine(root);
    const withoutRoot = skipWhile(allNodes, (node: ListNode) => node.position.length === 0);
    const withMoves = takeWhile(withoutRoot, (node: ListNode) => node.node.move !== undefined);
    return [...withMoves];
  }, [root]);

  function* getData(nodes: ListNode[]): Iterable<DataPoint> {
    for (let i = 0; i < nodes.length; i++) {
      const currentNode = nodes[i];
      const yValue = getChartEvaluation(currentNode.node);
      const [pos] = positionFromFen(currentNode.node.fen);
      const wdl = currentNode.node.score?.wdl;

      yield {
        name: `${Math.ceil(currentNode.node.halfMoves / 2)}.${
          pos?.turn === "black" ? "" : ".."
        } ${currentNode.node.san}${currentNode.node.annotations}`,
        cpText: getEvalText(currentNode.node, "cp"),
        wdlText: getEvalText(currentNode.node, "wdl"),
        yValue: yValue ?? null,
        movePath: currentNode.position,
        color: ANNOTATION_INFO[currentNode.node.annotations[0]]?.color || "gray",
        annotation: currentNode.node.annotations[0],
        White: wdl?.[0] ?? null,
        Draw: wdl?.[1] ?? null,
        Black: wdl?.[2] ?? null,
      };
    }
  }

  function gradientOffset(data: DataPoint[]) {
    const dataMax = Math.max(...data.map((i) => i.yValue ?? 0));
    const dataMin = Math.min(...data.map((i) => i.yValue ?? 0));

    if (dataMax <= 0) return 0;
    if (dataMin >= 0) return 1;

    return dataMax / (dataMax - dataMin);
  }

  const onChartClick: CategoricalChartFunc = (e) => {
    const match = data.find((d) => d.name === e.activeLabel);
    if (match) {
      goToMove(match.movePath);
    }
  };

  const phases = useMemo(() => {
    const validBoards = nodes.map((n) => positionFromFen(n.node.fen)[0]).filter((b) => b !== null);
    return getGamePhases(validBoards);
  }, [nodes]);

  const points = [...getData(nodes)];
  const data = points.map((point, index) => ({
    ...point,
    isolated: points[index - 1]?.yValue == null && points[index + 1]?.yValue == null,
  }));
  const currentPositionName = data.find((point) => equal(point.movePath, position))?.name;

  const middlegamePositionName =
    phases.middlegamePly !== null ? data[phases.middlegamePly]?.name : null;
  const endgamePositionName = phases.endgamePly !== null ? data[phases.endgamePly]?.name : null;

  const phaseLabels = (
    <ZIndexLayer zIndex={DefaultZIndexes.label}>
      {middlegamePositionName && (
        <PhaseLabel position={middlegamePositionName} next={endgamePositionName}>
          {t("Board.Analysis.Middlegame")}
        </PhaseLabel>
      )}
      {endgamePositionName && (
        <PhaseLabel position={endgamePositionName}>{t("Board.Analysis.Endgame")}</PhaseLabel>
      )}
    </ZIndexLayer>
  );
  const referenceLines = [
    {
      x: currentPositionName,
      color: theme.colors[theme.primaryColor][7],
    },
    ...(middlegamePositionName
      ? [
          {
            x: middlegamePositionName,
            color: "gray.5",
            strokeDasharray: "5 5",
          },
        ]
      : []),
    ...(endgamePositionName
      ? [
          {
            x: endgamePositionName,
            color: "gray.5",
            strokeDasharray: "5 5",
          },
        ]
      : []),
  ];
  const colouroffset = gradientOffset(data);

  const [preferredType, setChartType] = useAtom(reportTypeAtom);

  const isWDLDisabled = !data.some((point) => point.White !== null);

  const chartType = isWDLDisabled ? "CP" : preferredType;
  const waitingForScores = props.isAnalysing && !nodes.some(({ node }) => node.score);
  return (
    <Stack>
      <Box aria-busy={props.isAnalysing}>
        <Group justify="space-between" gap={4} mb="xs">
          <Text size="sm" fw={600}>
            {t("Board.Analysis.Evaluation")}
          </Text>
          <SegmentedControl
            data={[
              {
                value: "CP",
                label: "CP",
              },
              {
                value: "WDL",
                disabled: isWDLDisabled,
                label: isWDLDisabled ? (
                  <span aria-label={`WDL: ${t("Board.Analysis.EnableWDL")}`}>WDL</span>
                ) : (
                  "WDL"
                ),
              },
            ]}
            size="xs"
            value={chartType}
            onChange={(v) => setChartType(v as "CP" | "WDL")}
          />
        </Group>
        {waitingForScores && (
          <Center h={128}>
            <Loader size="sm" aria-label={t("Board.Analysis.GeneratingReport")} />
          </Center>
        )}
        {!waitingForScores && chartType === "CP" && (
          <AreaChart
            h={128}
            curveType="monotone"
            data={data}
            dataKey={"name"}
            series={[{ name: "yValue", color: "gray.5" }]}
            connectNulls={false}
            withXAxis={false}
            withYAxis={false}
            yAxisProps={{ domain: [-1, 1] }}
            type="split"
            fillOpacity={0.8}
            splitColors={["white", "black"]}
            splitOffset={colouroffset}
            activeDotProps={{ r: 3, strokeWidth: 1 }}
            dotProps={{ r: 0 }}
            referenceLines={referenceLines}
            areaChartProps={{
              onClick: onChartClick,
              style: {
                cursor: "pointer",
                borderRadius: "var(--mantine-radius-sm)",
              },
            }}
            areaProps={{
              isAnimationActive: false,
              dot: <CustomDot />,
            }}
            gridAxis="none"
            tooltipProps={{
              content: ({ payload, active }) => (
                <CustomTooltip active={active} payload={payload} type="cp" />
              ),
            }}
          >
            {phaseLabels}
          </AreaChart>
        )}
        {chartType === "WDL" && (
          <AreaChart
            h={128}
            curveType="monotone"
            data={data}
            dataKey={"name"}
            series={[
              { name: "White", color: "white" },
              { name: "Draw", color: "gray" },
              { name: "Black", color: "black" },
            ]}
            connectNulls={false}
            withXAxis={false}
            withYAxis={false}
            type="percent"
            fillOpacity={0.8}
            activeDotProps={{ r: 3, strokeWidth: 1 }}
            dotProps={{ r: 0 }}
            referenceLines={referenceLines}
            areaChartProps={{
              onClick: onChartClick,
              style: {
                cursor: "pointer",
                borderRadius: "var(--mantine-radius-sm)",
              },
            }}
            gridAxis="none"
            tooltipProps={{
              content: ({ payload, active }) => (
                <CustomTooltip active={active} payload={payload} type="wdl" />
              ),
            }}
          >
            {phaseLabels}
          </AreaChart>
        )}
      </Box>
    </Stack>
  );
}

function PhaseLabel({
  position,
  next,
  children,
}: {
  position: string;
  next?: string | null;
  children: string;
}) {
  const plot = usePlotArea();
  const scale = useXAxisScale();
  const ref = useRef<SVGTextElement>(null);
  const [width, setWidth] = useState(Infinity);
  const x = scale?.(position);
  const limit = next ? scale?.(next) : plot && plot.x + plot.width;

  useLayoutEffect(() => {
    if (ref.current) setWidth(ref.current.getComputedTextLength());
  }, [children, x, limit]);

  if (!plot || x == null || limit == null) return null;
  const padding = 5;
  return (
    <text
      ref={ref}
      x={x + padding}
      y={plot.y + 15}
      fontSize={12}
      fill="var(--mantine-color-text)"
      stroke="var(--mantine-color-body)"
      strokeWidth={3}
      strokeLinejoin="round"
      paintOrder="stroke fill"
      pointerEvents="none"
      visibility={width + 2 * padding <= limit - x ? "visible" : "hidden"}
    >
      {children}
    </text>
  );
}

function CustomTooltip({
  active,
  payload,
  type,
}: {
  active?: boolean;
  payload: readonly { payload?: DataPoint }[];
  type: "cp" | "wdl";
}) {
  if (active && payload && payload.length && payload[0].payload) {
    const dataPoint = payload[0].payload;
    return (
      <Paper px="md" py="sm" withBorder shadow="md" radius="md">
        <Text
          className={classes.tooltipTitle}
          c={dataPoint.color === "gray" ? undefined : dataPoint.color}
        >
          {dataPoint.name}
        </Text>
        <Text style={{ whiteSpace: "pre-line" }}>
          {type === "cp" ? dataPoint.cpText : dataPoint.wdlText}
        </Text>
      </Paper>
    );
  }
  return null;
}

function CustomDot(props: { cx?: number; cy?: number; payload?: any }) {
  const { cx, cy, payload } = props;
  if (!payload || payload.yValue === null) return null;
  if (!payload.annotation || !isBasicAnnotation(payload.annotation)) {
    if (!payload.isolated) return null;
    return <circle cx={cx} cy={cy} r={2} fill="var(--mantine-color-dimmed)" />;
  }
  return (
    <circle
      cx={cx}
      cy={cy}
      r={4}
      fill={`var(--mantine-color-${payload.color}-7)`}
      stroke="var(--mantine-color-body)"
      strokeWidth={1}
      style={{ pointerEvents: "none" }}
    />
  );
}

export default EvalChart;
