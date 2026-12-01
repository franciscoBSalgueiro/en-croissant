import { describe, expect, it, vi } from "vitest";
import { importDeepLink, type ImportDeepLinkPorts } from "./importDeepLink";
import type { FeedbackMessage, FeedbackPort } from "./feedback";

interface Tree {
    headers: { event: string };
}

function makePorts() {
    const calls: string[] = [];
    const feedback: FeedbackPort = {
        show: vi.fn((_id: string | null, _message: FeedbackMessage) => calls.push("show")),
        update: vi.fn((_id: string, _message: FeedbackMessage) => calls.push("update")),
        fail: vi.fn((_id: string | null, _message: FeedbackMessage) => calls.push("fail")),
    };
    const ports: ImportDeepLinkPorts<Tree> = {
        feedback,
        logError: vi.fn((message) => calls.push(`log:${message}`)),
        getGameFromUrl: vi.fn(async () => {
            calls.push("get-game");
            return "1. e4 e5 *";
        }),
        parsePGN: vi.fn(async () => {
            calls.push("parse-pgn");
            return { headers: { event: "Test match" } };
        }),
        getGameName: vi.fn((headers) => headers.event),
        publishTab: vi.fn(async () => {
            calls.push("publish-tab");
        }),
        navigateToBoard: vi.fn(async () => {
            calls.push("navigate");
        }),
    };
    return { calls, ports };
}

describe("importDeepLink", () => {
    it("shows progress, publishes the parsed game, navigates, then updates success", async () => {
        const { calls, ports } = makePorts();
        await importDeepLink("encroissant://import?url=https%3A%2F%2Fexample.test%2Fgame", ports);

        expect(calls).toEqual([
            "show",
            "get-game",
            "parse-pgn",
            "publish-tab",
            "navigate",
            "update",
        ]);
        expect(ports.feedback.show).toHaveBeenCalledWith(
            "importing-game-link",
            expect.objectContaining({
                title: { key: "Feedback.ImportingGame" },
                message: {
                    key: "Feedback.LoadingGameFrom",
                    params: { url: "https://example.test/game" },
                },
                timeout: false,
            }),
        );
        expect(ports.publishTab).toHaveBeenCalledWith({
            tab: { name: "Test match", type: "analysis" },
            pgn: "1. e4 e5 *",
        });
        expect(ports.feedback.update).toHaveBeenLastCalledWith(
            "importing-game-link",
            expect.objectContaining({
                title: { key: "Feedback.ImportSuccessful" },
                tone: "success",
            }),
        );
    });

    it("logs and updates the existing notification when import fails after progress appears", async () => {
        const { calls, ports } = makePorts();
        vi.mocked(ports.getGameFromUrl).mockRejectedValue(new Error("network down"));

        await importDeepLink("encroissant://import?url=https%3A%2F%2Fexample.test%2Fgame", ports);

        expect(calls[0]).toBe("show");
        expect(ports.logError).toHaveBeenCalledWith(
            "Failed to handle deep link URL: encroissant://import?url=https%3A%2F%2Fexample.test%2Fgame - Error: network down",
        );
        expect(ports.feedback.update).toHaveBeenCalledWith(
            "importing-game-link",
            expect.objectContaining({ title: { key: "Feedback.ImportFailed" }, tone: "error" }),
        );
        expect(ports.feedback.fail).not.toHaveBeenCalled();
    });

    it("fails without a correlation ID for an invalid link before progress appears", async () => {
        const { ports } = makePorts();
        await importDeepLink("not a url", ports);

        expect(ports.logError).toHaveBeenCalledWith(
            expect.stringMatching(/^Failed to handle deep link URL: not a url - TypeError:/),
        );
        expect(ports.feedback.fail).toHaveBeenCalledWith(
            null,
            expect.objectContaining({ title: { key: "Feedback.ImportError" }, tone: "error" }),
        );
        expect(ports.feedback.show).not.toHaveBeenCalled();
    });

    it("returns without side effects for unrelated protocols or hosts", async () => {
        const { ports } = makePorts();
        await importDeepLink("https://example.test", ports);
        await importDeepLink("encroissant://settings", ports);

        expect(ports.logError).not.toHaveBeenCalled();
        expect(ports.feedback.show).not.toHaveBeenCalled();
        expect(ports.feedback.fail).not.toHaveBeenCalled();
    });

    it("reports missing URLs before loading and no-PGN failures after loading", async () => {
        const missing = makePorts();
        await importDeepLink("encroissant://import", missing.ports);
        expect(missing.ports.feedback.fail).toHaveBeenCalledWith(
            null,
            expect.objectContaining({
                title: { key: "Feedback.ImportError" },
                message: { key: "Feedback.DeepLinkMissingUrl" },
            }),
        );

        const noPgn = makePorts();
        vi.mocked(noPgn.ports.getGameFromUrl).mockResolvedValue(null);
        await importDeepLink(
            "encroissant://import?url=https%3A%2F%2Fexample.test%2Fgame",
            noPgn.ports,
        );
        expect(noPgn.ports.feedback.update).toHaveBeenCalledWith(
            "importing-game-link",
            expect.objectContaining({
                title: { key: "Feedback.ImportFailed" },
                message: { key: "Feedback.DeepLinkMissingPgn" },
            }),
        );
    });
});
