export type FeedbackTone = "info" | "success" | "error" | "loading";
export type FeedbackIcon = "error" | "success";

export type FeedbackText =
    | { key: "Feedback.GenericError" }
    | { key: "Feedback.CommandLineOpenFailed" }
    | { key: "Feedback.ImportingGame" }
    | { key: "Feedback.LoadingGameFrom"; params: { url: string } }
    | { key: "Feedback.ImportSuccessful" }
    | { key: "Feedback.ImportSuccessfulMessage" }
    | { key: "Feedback.ImportFailed" }
    | { key: "Feedback.ImportError" }
    | { key: "Feedback.DeepLinkMissingUrl" }
    | { key: "Feedback.DeepLinkMissingPgn" }
    | { key: "Feedback.ChessComEventUrlNotSupported" }
    | { key: "Feedback.ChessComEventUrlNotSupportedMessage" }
    | { key: "Feedback.ChessComUnsupportedUrl" }
    | { key: "Feedback.ChessComUnsupportedUrlMessage" }
    | { key: "Feedback.ChessComFetchFailed" }
    | { key: "Feedback.ChessComGameNotFound"; params: { url: string } }
    | { key: "Feedback.ChessComInvalidResponse"; params: { url: string } }
    | { key: "Feedback.ChessComAccountFetchFailed" }
    | { key: "Feedback.ChessComAccountNotFound"; params: { username: string } }
    | { key: "Feedback.ChessComAccountInvalidResponse"; params: { username: string } }
    | { key: "Feedback.LichessAccountFetchFailed" }
    | { key: "Feedback.LichessAccountNotFound"; params: { username: string } }
    | { key: "Feedback.ChessComGamesFetchFailed" }
    | { key: "Feedback.ChessComGamesNotFound"; params: { username: string; archive: string } }
    | { key: "Feedback.ErrorDetails"; params: { message: string } };

export interface FeedbackMessage {
    title: FeedbackText;
    message: FeedbackText;
    tone?: FeedbackTone;
    timeout?: number | false;
    icon?: FeedbackIcon;
}

export interface FeedbackPort {
    show(id: string | null, message: FeedbackMessage): void;
    update(id: string, message: FeedbackMessage): void;
    fail(id: string | null, message: FeedbackMessage): void;
}

export const feedback = {
    genericError(message: string): FeedbackMessage {
        return {
            title: { key: "Feedback.GenericError" },
            message: { key: "Feedback.ErrorDetails", params: { message } },
            tone: "error",
            icon: "error",
        };
    },
    commandLineOpenFailed(errorMessage: string): FeedbackMessage {
        return {
            title: { key: "Feedback.CommandLineOpenFailed" },
            message: { key: "Feedback.ErrorDetails", params: { message: errorMessage } },
            tone: "error",
        };
    },
    importingGame(url: string): FeedbackMessage {
        return {
            title: { key: "Feedback.ImportingGame" },
            message: { key: "Feedback.LoadingGameFrom", params: { url } },
            tone: "loading",
            timeout: false,
        };
    },
    importSuccessful(): FeedbackMessage {
        return {
            title: { key: "Feedback.ImportSuccessful" },
            message: { key: "Feedback.ImportSuccessfulMessage" },
            tone: "success",
            timeout: 3000,
        };
    },
    importFailed(message: string | FeedbackText, notificationWasShown: boolean): FeedbackMessage {
        return {
            title: { key: notificationWasShown ? "Feedback.ImportFailed" : "Feedback.ImportError" },
            message:
                typeof message === "string"
                    ? { key: "Feedback.ErrorDetails", params: { message } }
                    : message,
            tone: "error",
            timeout: notificationWasShown ? 5000 : undefined,
        };
    },
    deepLinkMissingUrl(): FeedbackText {
        return { key: "Feedback.DeepLinkMissingUrl" };
    },
    deepLinkMissingPgn(): FeedbackText {
        return { key: "Feedback.DeepLinkMissingPgn" };
    },
    chessComEventUrlNotSupported(): FeedbackMessage {
        return {
            title: { key: "Feedback.ChessComEventUrlNotSupported" },
            message: { key: "Feedback.ChessComEventUrlNotSupportedMessage" },
            tone: "error",
            icon: "error",
        };
    },
    chessComUnsupportedUrl(): FeedbackMessage {
        return {
            title: { key: "Feedback.ChessComUnsupportedUrl" },
            message: { key: "Feedback.ChessComUnsupportedUrlMessage" },
            tone: "error",
            icon: "error",
        };
    },
    chessComFetchFailed(url: string): FeedbackMessage {
        return {
            title: { key: "Feedback.ChessComFetchFailed" },
            message: { key: "Feedback.ChessComGameNotFound", params: { url } },
            tone: "error",
            icon: "error",
        };
    },
    chessComInvalidResponse(url: string): FeedbackMessage {
        return {
            title: { key: "Feedback.ChessComFetchFailed" },
            message: { key: "Feedback.ChessComInvalidResponse", params: { url } },
            tone: "error",
            icon: "error",
        };
    },
    chessComAccountNotFound(username: string): FeedbackMessage {
        return {
            title: { key: "Feedback.ChessComAccountFetchFailed" },
            message: { key: "Feedback.ChessComAccountNotFound", params: { username } },
            tone: "error",
            icon: "error",
        };
    },
    chessComAccountInvalidResponse(username: string): FeedbackMessage {
        return {
            title: { key: "Feedback.ChessComAccountFetchFailed" },
            message: { key: "Feedback.ChessComAccountInvalidResponse", params: { username } },
            tone: "error",
            icon: "error",
        };
    },
    lichessAccountNotFound(username: string): FeedbackMessage {
        return {
            title: { key: "Feedback.LichessAccountFetchFailed" },
            message: { key: "Feedback.LichessAccountNotFound", params: { username } },
            tone: "error",
            icon: "error",
        };
    },
    chessComGamesNotFound(username: string, archive: string): FeedbackMessage {
        return {
            title: { key: "Feedback.ChessComGamesFetchFailed" },
            message: { key: "Feedback.ChessComGamesNotFound", params: { username, archive } },
            tone: "error",
            icon: "error",
        };
    },
};
