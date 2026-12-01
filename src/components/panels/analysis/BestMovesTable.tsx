import { Skeleton, Table, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { BestMoves } from "@/bindings";
import type { ChessopsError } from "@/utils/chessops";
import { chessopsError, swapMove } from "@/utils/chessops";
import AnalysisRow from "./AnalysisRow";

interface BestMovesTableProps {
  error: ChessopsError | null;
  isGameOver: boolean;
  engineVariations: BestMoves[] | undefined;
  enabled: boolean;
  multiPv: number;
  finalFen: string | null;
  effectiveThreat: boolean;
  halfMoves: number;
  orientation: "white" | "black";
  engineName: string;
}

export function BestMovesTable({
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
  const hasVariations = (engineVariations?.length ?? 0) > 0;
  const showRows = !isGameOver && !error && finalFen && engineVariations;

  return (
    <Table>
      <Table.Tbody>
        {error && <TableMessage>Invalid position: {chessopsError(error)}</TableMessage>}
        {isGameOver && <TableMessage>Game is over</TableMessage>}
        {engineVariations && engineVariations.length === 0 && !isGameOver && (
          <TableMessage>No analysis available</TableMessage>
        )}
        {!isGameOver && !error && !engineVariations && enabled && (
          <SkeletonRows count={multiPv} />
        )}
        {!isGameOver && !error && !engineVariations && !enabled && (
          <TableMessage>{t("Board.Analysis.InactiveEngine")}</TableMessage>
        )}
        {showRows &&
          hasVariations &&
          engineVariations.map((engineVariation, index) => (
            <AnalysisRow
              key={index}
              engine={engineName}
              moves={engineVariation.sanMoves}
              score={engineVariation.score}
              halfMoves={halfMoves}
              threat={effectiveThreat}
              fen={effectiveThreat ? swapMove(finalFen) : finalFen}
              orientation={orientation}
            />
          ))}
      </Table.Tbody>
    </Table>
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
