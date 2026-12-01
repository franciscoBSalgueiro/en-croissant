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
};
