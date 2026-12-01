import { describe, expect, it, vi } from "vitest";
import type { FeedbackMessage, FeedbackPort } from "@/application/feedback/feedback";
import type { GetGameFromUrlPorts } from "./getGameFromUrl";
import { getChessComGameFromUrl, getGameFromUrl } from "./getGameFromUrl";

function makePorts() {
    const feedback: FeedbackPort = {
        show: vi.fn(),
        update: vi.fn(),
        fail: vi.fn((_id: string | null, _message: FeedbackMessage) => undefined),
    };
    const ports: GetGameFromUrlPorts = {
        chessCom: { getGame: vi.fn(async () => ({ kind: "ok" as const, pgn: "chesscom pgn" })) },
        lichess: { getGame: vi.fn(async (id: string) => `lichess pgn ${id}`) },
        feedback,
        log: { error: vi.fn() },
    };
    return { feedback, ports };
}

describe("network game import use case", () => {
    it("routes direct Chess.com URLs and preserves branch precedence", async () => {
        const { ports } = makePorts();
        await expect(getGameFromUrl("https://www.chess.com/game/live/123", ports)).resolves.toBe(
            "chesscom pgn",
        );
        expect(ports.chessCom.getGame).toHaveBeenCalledWith("123", "live");
        await expect(getGameFromUrl("https://lichess.org/chess.com/game/123", ports)).resolves.toBe(
            "chesscom pgn",
        );
        expect(ports.lichess.getGame).not.toHaveBeenCalled();
    });

    it("logs and notifies for unsupported Chess.com paths, then retains the generic caller error", async () => {
        const { feedback, ports } = makePorts();
        const url = "https://www.chess.com/events/championship";
        await expect(getGameFromUrl(url, ports)).rejects.toThrow("Failed to load Chess.com game");
        expect(ports.log.error).toHaveBeenCalledWith(`Event URLs are not supported: ${url}`);
        expect(feedback.fail).toHaveBeenCalledWith(
            null,
            expect.objectContaining({ title: { key: "Feedback.ChessComEventUrlNotSupported" } }),
        );
        expect(ports.chessCom.getGame).not.toHaveBeenCalled();
    });

    it("keeps the Chess.com standalone entry point's null result and policy", async () => {
        const { feedback, ports } = makePorts();
        const url = "https://www.chess.com/member/player";
        await expect(getChessComGameFromUrl(url, ports)).resolves.toBeNull();
        expect(ports.log.error).toHaveBeenCalledWith(`Unsupported Chess.com URL format: ${url}`);
        expect(feedback.fail).toHaveBeenCalledWith(
            null,
            expect.objectContaining({ title: { key: "Feedback.ChessComUnsupportedUrl" } }),
        );
    });

    it("applies typed Chess.com not-found and invalid-response messages", async () => {
        const missing = makePorts();
        vi.mocked(missing.ports.chessCom.getGame).mockResolvedValue({
            kind: "not_found",
            status: 404,
            url: "https://www.chess.com/callback/live/game/123",
        });
        const gameUrl = "https://www.chess.com/game/live/123";
        await expect(getGameFromUrl(gameUrl, missing.ports)).rejects.toThrow(
            "Failed to load Chess.com game",
        );
        expect(missing.ports.log.error).toHaveBeenCalledWith(
            "Failed to fetch Chess.com game: 404 https://www.chess.com/callback/live/game/123",
        );
        expect(missing.feedback.fail).toHaveBeenCalledWith(
            null,
            expect.objectContaining({
                message: { key: "Feedback.ChessComGameNotFound", params: { url: gameUrl } },
            }),
        );

        const invalid = makePorts();
        vi.mocked(invalid.ports.chessCom.getGame).mockResolvedValue({
            kind: "invalid_response",
            status: 200,
            url: "https://www.chess.com/callback/live/game/123",
            details: "bad DTO",
        });
        await expect(getChessComGameFromUrl(gameUrl, invalid.ports)).resolves.toBeNull();
        expect(invalid.ports.log.error).toHaveBeenCalledWith(
            "Invalid response for Chess.com game: 200 https://www.chess.com/callback/live/game/123\nbad DTO",
        );
        expect(invalid.feedback.fail).toHaveBeenCalledWith(
            null,
            expect.objectContaining({
                message: { key: "Feedback.ChessComInvalidResponse", params: { url: gameUrl } },
            }),
        );
    });

    it("extracts Lichess IDs and preserves provider throws", async () => {
        const { ports } = makePorts();
        await expect(
            getGameFromUrl("https://lichess.org/game/export/AbCd1234/white", ports),
        ).resolves.toBe("lichess pgn AbCd1234");
        expect(ports.lichess.getGame).toHaveBeenCalledWith("AbCd1234");
        await expect(
            getGameFromUrl("https://lichess.org/game/export/white/black", ports),
        ).rejects.toThrow("Failed to load lichess game: invalid URL");
        await expect(getGameFromUrl("https://lichess.org/game", ports)).rejects.toThrow(
            "Failed to load lichess game: invalid URL",
        );
    });

    it("preserves unsupported-provider errors", async () => {
        const { ports } = makePorts();
        const url = "https://example.test/a-game";
        await expect(getGameFromUrl(url, ports)).rejects.toThrow(
            `Failed to load game from unsupported URL: ${url}`,
        );
    });
});
