import { feedback, type FeedbackPort, type FeedbackText } from "./feedback";

const importNotificationId = "importing-game-link";

class DeepLinkImportError extends Error {
    constructor(
        message: string,
        readonly feedbackText: FeedbackText,
    ) {
        super(message);
    }
}

export interface DeepLinkTree {
    headers: unknown;
}

export interface ImportedGameTab {
    tab: { name: string; type: "analysis" };
    pgn: string;
}

export interface ImportDeepLinkPorts<Tree extends DeepLinkTree> {
    feedback: FeedbackPort;
    logError(message: string): void;
    getGameFromUrl(url: string): Promise<string | null | undefined>;
    parsePGN(pgn: string): Promise<Tree>;
    getGameName(headers: Tree["headers"]): string;
    publishTab(input: ImportedGameTab): Promise<unknown>;
    navigateToBoard(): Promise<unknown>;
}

export async function importDeepLink<Tree extends DeepLinkTree>(
    urlString: string,
    ports: ImportDeepLinkPorts<Tree>,
): Promise<void> {
    let notificationShown = false;
    try {
        const url = new URL(urlString);
        if (url.protocol !== "encroissant:") return;
        if (url.host !== "import") return;

        const gameUrl = url.searchParams.get("url");
        if (!gameUrl) {
            throw new DeepLinkImportError(
                "No URL parameter provided in encroissant://import",
                feedback.deepLinkMissingUrl(),
            );
        }

        ports.feedback.show(importNotificationId, feedbackImportingGame(gameUrl));
        notificationShown = true;

        const pgn = await ports.getGameFromUrl(gameUrl);
        if (!pgn) throw new DeepLinkImportError("No PGN data found", feedback.deepLinkMissingPgn());

        const tree = await ports.parsePGN(pgn);
        await ports.publishTab({
            tab: { name: ports.getGameName(tree.headers), type: "analysis" },
            pgn,
        });
        await ports.navigateToBoard();

        ports.feedback.update(importNotificationId, feedbackImportSucceeded());
    } catch (cause) {
        ports.logError(`Failed to handle deep link URL: ${urlString} - ${cause}`);
        const errorMessage = cause instanceof Error ? cause.message : String(cause);
        const failure = feedbackImportFailed(
            cause instanceof DeepLinkImportError ? cause.feedbackText : errorMessage,
            notificationShown,
        );
        if (notificationShown) ports.feedback.update(importNotificationId, failure);
        else ports.feedback.fail(null, failure);
    }
}

const feedbackImportingGame = (url: string) => feedback.importingGame(url);
const feedbackImportSucceeded = () => feedback.importSuccessful();
const feedbackImportFailed = (message: string | FeedbackText, shown: boolean) =>
    feedback.importFailed(message, shown);
