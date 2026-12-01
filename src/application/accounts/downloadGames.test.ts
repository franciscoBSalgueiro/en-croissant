import { describe, expect, it, vi } from "vitest";
import type { FeedbackMessage, FeedbackPort } from "@/application/feedback/feedback";
import type {
    AccountDownloadFilePort,
    AccountProgressPort,
    AccountLogPort,
    ChessComDownloadPort,
    LichessDownloadPort,
} from "./ports";
import { downloadChessComGames, downloadLichessGames } from "./downloadGames";

function makeDeps() {
    const feedback: FeedbackPort = {
        show: vi.fn(),
        update: vi.fn(),
        fail: vi.fn((_id: string | null, _message: FeedbackMessage) => undefined),
    };
    const log: AccountLogPort = { info: vi.fn(), error: vi.fn() };
    const files: AccountDownloadFilePort = {
        pathFor: vi.fn(async () => "/db/Player_chesscom.pgn"),
        clear: vi.fn(),
        append: vi.fn(),
    };
    const progress: AccountProgressPort = { emit: vi.fn() };
    return { feedback, log, files, progress };
}

describe("account download use cases", () => {
    it("filters Chess.com archives by the approximate month and emits independent progress events", async () => {
        const deps = makeDeps();
        const provider: ChessComDownloadPort = {
            getArchives: vi.fn(async () => [
                "https://api.chess.com/pub/player/Player/games/2023/11",
                "https://api.chess.com/pub/player/Player/games/2023/12",
            ]),
            getGames: vi.fn<ChessComDownloadPort["getGames"]>(async () => ({
                kind: "ok" as const,
                status: 200,
                url: "https://api.chess.com/archive",
                games: [{ pgn: "one" }, { pgn: null }],
            })),
        };
        const timestamp = new Date(2023, 11, 12).getTime();
        await downloadChessComGames("Player", timestamp, {
            provider,
            ...deps,
        });
        expect(provider.getGames).toHaveBeenCalledTimes(1);
        expect(provider.getGames).toHaveBeenCalledWith(
            "https://api.chess.com/pub/player/Player/games/2023/12",
        );
        expect(deps.files.clear).toHaveBeenCalledWith("/db/Player_chesscom.pgn");
        expect(deps.files.append).toHaveBeenCalledWith("/db/Player_chesscom.pgn", "one\n");
        expect(deps.progress.emit).toHaveBeenNthCalledWith(1, "chesscom_Player", 0);
        expect(deps.progress.emit).toHaveBeenNthCalledWith(2, "chesscom_Player", 100);
        expect(deps.feedback.fail).not.toHaveBeenCalled();
    });

    it("notifies and stops Chess.com archive writes on invalid games", async () => {
        const deps = makeDeps();
        const provider: ChessComDownloadPort = {
            getArchives: vi.fn(async () => ["https://api.chess.com/games/2024/01"]),
            getGames: vi.fn<ChessComDownloadPort["getGames"]>(async () => ({
                kind: "invalid_response" as const,
                status: 200,
                url: "https://api.chess.com/games/2024/01",
            })),
        };
        await downloadChessComGames("Player", null, { provider, ...deps });
        expect(deps.log.error).toHaveBeenCalledWith(
            "Failed to fetch Chess.com games: 200 https://api.chess.com/games/2024/01",
        );
        expect(deps.feedback.fail).toHaveBeenCalledWith(
            null,
            expect.objectContaining({
                message: {
                    key: "Feedback.ChessComGamesNotFound",
                    params: { username: "Player", archive: "https://api.chess.com/games/2024/01" },
                },
            }),
        );
        expect(deps.files.append).not.toHaveBeenCalled();
        expect(deps.progress.emit).not.toHaveBeenCalled();
    });

    it("builds the Lichess export request without logging the token", async () => {
        const download: LichessDownloadPort = { download: vi.fn(async () => undefined) };
        await downloadLichessGames("Player", 123, 10, "private-token", download);
        expect(download.download).toHaveBeenCalledWith({
            username: "Player",
            url: "https://lichess.org/api/games/user/Player?perfType=ultraBullet,bullet,blitz,rapid,classical,correspondence&rated=true&sort=dateAsc&since=123",
            token: "private-token",
            totalSize: 9000,
        });
    });
});
