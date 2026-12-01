import { Skeleton, Table, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { AnalysisMove } from "@/domain/tree";
import type { ChessopsError } from "@/utils/chessops";
import { chessopsError, swapMove } from "@/utils/chessops";
import AnalysisRow from "./AnalysisRow";

interface BestMovesTableProps {
  error: ChessopsError | null;
  isGameOver: boolean;
  engineVariations: Pick<AnalysisMove, "sanMoves" | "score">[] | undefined;
  enabled: boolean;
  multiPv: number;
  finalFen: string | null;
  effectiveThreat: boolean;
  halfMoves: number;
  orientation: "white" | "black";
  engineName: string;
}

export function BestMovesTable(props: BestMovesTableProps) {
  return (
    <Table>
      <Table.Tbody>
        <BestMovesRows {...props} />
      </Table.Tbody>
    </Table>
  );
}

function BestMovesRows({
  error,
  isGameOver,
  engineVariations,
  enabled,
  multiPv,
  finalFen,
  effectiveThreat,
  halfMoves,
  orientation,
  engineName,
}: BestMovesTableProps) {
  const { t } = useTranslation();

  if (error) {
    return <TableMessage>Invalid position: {chessopsError(error)}</TableMessage>;
  }
  if (isGameOver) {
    return <TableMessage>Game is over</TableMessage>;
  }
  if (!engineVariations) {
    return enabled ? (
      <SkeletonRows count={multiPv} />
    ) : (
      <TableMessage>{t("Board.Analysis.InactiveEngine")}</TableMessage>
    );
  }
  if (engineVariations.length === 0) {
    return <TableMessage>No analysis available</TableMessage>;
  }
  if (!finalFen) return null;

  return (
    <VariationRows
      variations={engineVariations}
      engineName={engineName}
      halfMoves={halfMoves}
      effectiveThreat={effectiveThreat}
      finalFen={finalFen}
      orientation={orientation}
    />
  );
}

function VariationRows({
  variations,
  engineName,
  halfMoves,
  effectiveThreat,
  finalFen,
  orientation,
}: {
  variations: Pick<AnalysisMove, "sanMoves" | "score">[];
  engineName: string;
  halfMoves: number;
  effectiveThreat: boolean;
  finalFen: string;
  orientation: "white" | "black";
}) {
  const fen = effectiveThreat ? swapMove(finalFen) : finalFen;

  return (
    <>
      {variations.map((variation, index) => (
        <AnalysisRow
          key={index}
          engine={engineName}
          moves={variation.sanMoves}
          score={variation.score}
          halfMoves={halfMoves}
          threat={effectiveThreat}
          fen={fen}
          orientation={orientation}
        />
      ))}
    </>
  );
}

function TableMessage({ children }: { children: React.ReactNode }) {
  return (
    <Table.Tr>
      <Table.Td>
        <Text ta="center" my="lg">
          {children}
        </Text>
      </Table.Td>
    </Table.Tr>
  );
}

function SkeletonRows({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, index) => (
        <Table.Tr key={index}>
          <Table.Td>
            <Skeleton height={35} radius="xl" p={5} />
          </Table.Td>
        </Table.Tr>
      ))}
    </>
  );
}
