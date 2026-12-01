import { describe, expect, it, vi } from "vitest";
import type { FeedbackMessage, FeedbackPort } from "@/application/feedback/feedback";
import type { ChessComAccountPort, LichessAccountPort } from "./ports";
import { lookupChessComAccount, lookupLichessAccount } from "./lookupAccount";

const okChessCom = { kind: "ok" as const, account: { chess_blitz: undefined } };

function makeDeps() {
    const fail = vi.fn((_id: string | null, _message: FeedbackMessage) => undefined);
    const feedback: FeedbackPort = {
        show: vi.fn(),
        update: vi.fn(),
        fail,
    };
    const log = { error: vi.fn() };
    return { feedback, fail, log };
}

describe("account lookup use cases", () => {
    it("returns provider accounts without feedback", async () => {
        const deps = makeDeps();
        const chessCom: ChessComAccountPort = { getAccount: vi.fn(async () => okChessCom) };
        await expect(
            lookupChessComAccount("Player", { account: chessCom, ...deps }),
        ).resolves.toEqual(okChessCom.account);
        expect(deps.feedback.fail).not.toHaveBeenCalled();

        const lichess: LichessAccountPort = {
            getAccount: vi.fn(
                async () => ({ kind: "ok", account: { id: "p", username: "p" } }) as never,
            ),
        };
        await expect(
            lookupLichessAccount({ username: "p" }, { account: lichess, ...deps }),
        ).resolves.toMatchObject({ id: "p" });
    });

    it("logs and returns null for Chess.com missing or invalid account data", async () => {
        const deps = makeDeps();
        const account: ChessComAccountPort = {
            getAccount: vi
                .fn()
                .mockResolvedValueOnce({
                    kind: "not_found",
                    status: 404,
                    url: "https://api.test/u",
                })
                .mockResolvedValueOnce({
                    kind: "invalid_response",
                    status: 200,
                    url: "https://api.test/u",
                    details: "bad stats",
                }),
        };
        await expect(lookupChessComAccount("Player", { account, ...deps })).resolves.toBeNull();
        expect(deps.log.error).toHaveBeenLastCalledWith(
            "Failed to fetch Chess.com account: 404 https://api.test/u",
        );
        expect(deps.fail).toHaveBeenLastCalledWith(
            null,
            expect.objectContaining({
                message: {
                    key: "Feedback.ChessComAccountNotFound",
                    params: { username: "Player" },
                },
            }),
        );

        await expect(lookupChessComAccount("Player", { account, ...deps })).resolves.toBeNull();
        expect(deps.log.error).toHaveBeenLastCalledWith(
            "Invalid response for Chess.com account: 200 https://api.test/u\nbad stats",
        );
    });

    it("does not include a Lichess token in errors or feedback", async () => {
        const deps = makeDeps();
        const account: LichessAccountPort = {
            getAccount: vi.fn<LichessAccountPort["getAccount"]>(async () => ({
                kind: "not_found",
                status: 401,
                url: "https://lichess.org/api/account",
            })),
        };
        await expect(
            lookupLichessAccount({ token: "secret-token" }, { account, ...deps }),
        ).resolves.toBeNull();
        expect(deps.log.error).toHaveBeenCalledWith(
            "Failed to fetch Lichess account: 401 https://lichess.org/api/account",
        );
        expect(JSON.stringify(deps.fail.mock.calls)).not.toContain("secret-token");
    });
});
