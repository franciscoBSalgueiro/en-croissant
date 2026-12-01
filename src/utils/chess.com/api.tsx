import type { ChessComStats } from "@/application/accounts/ports";
import { gameImports } from "@/presentation/gameImports";

export type { ChessComStats } from "@/application/accounts/ports";

export async function getChessComAccount(player: string): Promise<ChessComStats | null> {
  return gameImports.lookupChessComAccount(player);
}

export async function downloadChessCom(player: string, timestamp: number | null) {
  return gameImports.downloadChessComGames(player, timestamp);
}

export async function getChesscomGame(gameURL: string) {
  return gameImports.getChessComGameFromUrl(gameURL);
}

export function getStats(stats: ChessComStats) {
  const statsArray = [];
  if (stats.chess_bullet) {
    statsArray.push({
      value: stats.chess_bullet.last.rating,
      label: "Bullet",
    });
  }
  if (stats.chess_blitz) {
    statsArray.push({
      value: stats.chess_blitz.last.rating,
      label: "Blitz",
    });
  }
  if (stats.chess_rapid) {
    statsArray.push({
      value: stats.chess_rapid.last.rating,
      label: "Rapid",
    });
  }
  if (stats.chess_daily) {
    statsArray.push({
      value: stats.chess_daily.last.rating,
      label: "Daily",
    });
  }
  return statsArray;
}
