import { feedback as feedbackMessages, type FeedbackPort } from "@/application/feedback/feedback";
import type { NetworkLogPort } from "@/application/network-imports/ports";
import type {
    ChessComAccountPort,
    ChessComStats,
    LichessAccount,
    LichessAccountPort,
} from "./ports";

export async function lookupChessComAccount(
    username: string,
    ports: { account: ChessComAccountPort; feedback: FeedbackPort; log: NetworkLogPort },
): Promise<ChessComStats | null> {
    const result = await ports.account.getAccount(username);
    if (result.kind === "ok") return result.account;
    if (result.kind === "not_found") {
        ports.log.error(`Failed to fetch Chess.com account: ${result.status} ${result.url}`);
        ports.feedback.fail(null, feedbackMessages.chessComAccountNotFound(username));
        return null;
    }

    ports.log.error(
        `Invalid response for Chess.com account: ${result.status} ${result.url}\n${result.details}`,
    );
    ports.feedback.fail(null, feedbackMessages.chessComAccountInvalidResponse(username));
    return null;
}

export async function lookupLichessAccount(
    input: { token?: string; username?: string },
    ports: { account: LichessAccountPort; feedback: FeedbackPort; log: NetworkLogPort },
): Promise<LichessAccount | null> {
    const result = await ports.account.getAccount(input);
    if (result.kind === "ok") return result.account;
    ports.log.error(`Failed to fetch Lichess account: ${result.status} ${result.url}`);
    ports.feedback.fail(null, feedbackMessages.lichessAccountNotFound(String(input.username)));
    return null;
}
