import { notifications } from "@mantine/notifications";
import { IconX } from "@tabler/icons-react";
import { resolve } from "@tauri-apps/api/path";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { fetch } from "@tauri-apps/plugin-http";
import { error, info } from "@tauri-apps/plugin-log";
import { Chess } from "chessops";
import { ChildNode, defaultGame, makePgn, type PgnNodeData } from "chessops/pgn";
import { makeSan } from "chessops/san";
import { z } from "zod";
import { events } from "@/bindings";
import { apiHeaders } from "@/utils/http";
import { getDatabasesDir } from "../directories";
import { chesscomGamePath } from "../gameUrl";
import { decodeTCN } from "./tcn";

const baseURL = "https://api.chess.com";

const ChessComPerf = z.object({
  last: z.object({
    rating: z.number(),
    date: z.number(),
    rd: z.number().optional(),
  }),
  record: z.object({
    win: z.number(),
    loss: z.number(),
    draw: z.number(),
  }),
});

const ChessComStatsSchema = z.object({
  chess_daily: ChessComPerf.optional(),
  chess_rapid: ChessComPerf.optional(),
  chess_blitz: ChessComPerf.optional(),
  chess_bullet: ChessComPerf.optional(),
});
export type ChessComStats = z.infer<typeof ChessComStatsSchema>;

type Archive = {
  archives: string[];
};

const ChessComPlayer = z.object({
  rating: z.number(),
  result: z.string(),
  username: z.string(),
});

const ChessComGames = z.object({
  games: z.array(
    z.object({
      url: z.string(),
      pgn: z.string().nullish(),
      time_control: z.string(),
      end_time: z.number(),
      rated: z.boolean(),
      initial_setup: z.string(),
      fen: z.string(),
      rules: z.string(),
      white: ChessComPlayer,
      black: ChessComPlayer,
    }),
  ),
});

export async function getChessComAccount(player: string): Promise<ChessComStats | null> {
  const url = `${baseURL}/pub/player/${player.toLowerCase()}/stats`;
  const response = await fetch(url, { headers: apiHeaders(), method: "GET" });
  if (!response.ok) {
    error(`Failed to fetch Chess.com account: ${response.status} ${response.url}`);
    notifications.show({
      title: "Failed to fetch Chess.com account",
      message: `Could not find account "${player}" on chess.com`,
      color: "red",
      icon: <IconX />,
    });
    return null;
  }
  const data = await response.json();
  const stats = ChessComStatsSchema.safeParse(data);
  if (!stats.success) {
    error(
      `Invalid response for Chess.com account: ${response.status} ${response.url}\n${stats.error}`,
    );
    notifications.show({
      title: "Failed to fetch Chess.com account",
      message: `Invalid response for "${player}" on chess.com`,
      color: "red",
      icon: <IconX />,
    });
    return null;
  }
  return stats.data;
}

async function getGameArchives(player: string) {
  const url = `${baseURL}/pub/player/${player}/games/archives`;
  const response = await fetch(url, { headers: apiHeaders(), method: "GET" });
  return (await response.json()) as Archive;
}

export async function downloadChessCom(player: string, timestamp: number | null) {
  const timestampDate = new Date(timestamp ?? 0);
  const approximateDate = new Date(timestampDate.getFullYear(), timestampDate.getMonth(), 1);
  const archives = await getGameArchives(player);
  const file = await resolve(await getDatabasesDir(), `${player}_chesscom.pgn`);
  const gamesWithoutPgn: string[] = [];
  const failedArchives: string[] = [];
  info(`Found ${archives.archives.length} archives for ${player}`);
  await writeTextFile(file, "", {
    append: false,
  });
  const filteredArchives = archives.archives.filter((archive) => {
    const [year, month] = archive.split("/").slice(-2);
    const archiveDate = new Date(Number.parseInt(year), Number.parseInt(month) - 1);
    return archiveDate >= approximateDate;
  });

  for (const [index, archive] of filteredArchives.entries()) {
    info(`Fetching games for ${player} from ${archive}`);
    let games: z.infer<typeof ChessComGames> | null = null;
    let failureReason: string | null = null;
    try {
      const response = await fetch(archive, {
        headers: apiHeaders(),
        method: "GET",
      });
      if (!response.ok) {
        failureReason = `HTTP ${response.status} ${response.url}`;
      } else {
        const parsed = ChessComGames.safeParse(await response.json());
        if (parsed.success) {
          games = parsed.data;
        } else {
          failureReason = parsed.error.message;
        }
      }
    } catch (e) {
      failureReason = e instanceof Error ? e.message : String(e);
    }

    if (failureReason || !games) {
      const message = `Archive: ${archive}\n${failureReason ?? "Invalid archive response"}`;
      error(`Failed to fetch Chess.com games: ${message}`);
      failedArchives.push(archive);
    } else {
      gamesWithoutPgn.push(...games.games.filter((game) => !game.pgn).map((game) => game.url));
      await writeTextFile(
        file,
        games.games
          .map((g) => g.pgn)
          .filter(Boolean)
          .join("\n"),
        {
          append: true,
        },
      );
    }

    events.progressEvent.emit({
      finished: false,
      id: `chesscom_${player}`,
      progress: ((index + 1) / filteredArchives.length) * 100,
    });
  }
  if (failedArchives.length > 0) {
    notifications.show({
      title: "Some Chess.com archives could not be downloaded",
      message: failedArchives.join("\n"),
      color: "red",
      icon: <IconX />,
    });
  }
  if (gamesWithoutPgn.length > 0) {
    notifications.show({
      title: "Some Chess.com games could not be downloaded",
      message: gamesWithoutPgn.join("\n"),
      color: "red",
      icon: <IconX />,
    });
  }
  events.progressEvent.emit({
    finished: false,
    id: `chesscom_${player}`,
    progress: 100,
  });
}

const chessComGameSchema = z.object({
  game: z.object({
    moveList: z.string(),
    pgnHeaders: z.record(z.string(), z.union([z.string(), z.number()])),
  }),
});

export async function getChesscomGame(gameURL: string) {
  const match = new URL(gameURL).pathname.match(chesscomGamePath);

  if (!match) {
    const eventRegex = /chess.com\/events/;
    if (gameURL.match(eventRegex)) {
      error(`Event URLs are not supported: ${gameURL}`);
      notifications.show({
        title: "Event URLs not supported",
        message: "Event URLs cannot be imported directly. Please import the PGN instead.",
        color: "red",
        icon: <IconX />,
      });
      return null;
    }
    error(`Unsupported Chess.com URL format: ${gameURL}`);
    notifications.show({
      title: "Unsupported URL format",
      message:
        "The URL format is not recognized. Please use a direct game link like https://www.chess.com/game/live/12345",
      color: "red",
      icon: <IconX />,
    });
    return null;
  }

  const gameType = match[1] || "live";
  const gameId = match[2];

  const response = await fetch(`https://www.chess.com/callback/${gameType}/game/${gameId}`, {
    headers: apiHeaders(),
    method: "GET",
  });

  if (!response.ok) {
    error(`Failed to fetch Chess.com game: ${response.status} ${response.url}`);
    notifications.show({
      title: "Failed to fetch Chess.com game",
      message: `Could not find game "${gameURL}" on chess.com`,
      color: "red",
      icon: <IconX />,
    });
    return null;
  }

  const apiData = await response.json();
  const gameData = chessComGameSchema.safeParse(apiData);
  if (!gameData.success) {
    error(
      `Invalid response for Chess.com game: ${response.status} ${response.url}\n${gameData.error}`,
    );
    notifications.show({
      title: "Failed to fetch Chess.com game",
      message: `Invalid response for "${gameURL}" on chess.com`,
      color: "red",
      icon: <IconX />,
    });
    return null;
  }

  const moveList = gameData.data.game.moveList;
  const pgnHeaders = gameData.data.game.pgnHeaders;
  const moves = moveList.match(/.{1,2}/g);
  if (!moves) {
    return "";
  }
  const game = defaultGame<PgnNodeData>(
    () => new Map(Object.entries(pgnHeaders).map(([k, v]) => [k, v.toString()])),
  );
  const chess = Chess.default();

  let lastNode = game.moves;
  for (const move of moves) {
    const m = decodeTCN(move);
    lastNode.children.push(
      new ChildNode({
        san: makeSan(chess, m),
      }),
    );
    chess.play(m);
    lastNode = lastNode.children[0];
  }

  return makePgn(game);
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
