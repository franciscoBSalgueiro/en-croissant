import { notifications, type NotificationData } from "@mantine/notifications";
import { IconCheck, IconX } from "@tabler/icons-react";
import i18n from "i18next";
import type { FeedbackMessage, FeedbackPort, FeedbackText } from "@/application/feedback/feedback";

type NotificationDriver = Pick<typeof notifications, "show" | "update">;
type FeedbackTranslator = (text: FeedbackText) => string;
type I18nTranslator = Pick<typeof i18n, "t">;

export function createFeedbackTextTranslator(translator: I18nTranslator): FeedbackTranslator {
  return (text) => {
    switch (text.key) {
      case "Feedback.GenericError":
        return translator.t("Feedback.GenericError", { defaultValue: "Error" }) || "Error";
      case "Feedback.CommandLineOpenFailed":
        return (
          translator.t("Feedback.CommandLineOpenFailed", { defaultValue: "Failed to open file" }) ||
          "Failed to open file"
        );
      case "Feedback.ImportingGame":
        return (
          translator.t("Feedback.ImportingGame", { defaultValue: "Importing game" }) ||
          "Importing game"
        );
      case "Feedback.LoadingGameFrom":
        return (
          translator.t("Feedback.LoadingGameFrom", {
            ...text.params,
            interpolation: { escapeValue: false },
            defaultValue: "Loading game from {{url}}...",
          }) || `Loading game from ${text.params.url}...`
        );
      case "Feedback.ImportSuccessful":
        return (
          translator.t("Feedback.ImportSuccessful", { defaultValue: "Import successful" }) ||
          "Import successful"
        );
      case "Feedback.ImportSuccessfulMessage":
        return (
          translator.t("Feedback.ImportSuccessfulMessage", {
            defaultValue: "Game imported successfully",
          }) || "Game imported successfully"
        );
      case "Feedback.ImportFailed":
        return (
          translator.t("Feedback.ImportFailed", { defaultValue: "Import failed" }) ||
          "Import failed"
        );
      case "Feedback.ImportError":
        return (
          translator.t("Feedback.ImportError", { defaultValue: "Import error" }) || "Import error"
        );
      case "Feedback.DeepLinkMissingUrl":
        return (
          translator.t("Feedback.DeepLinkMissingUrl", {
            defaultValue: "No URL parameter provided in encroissant://import",
          }) || "No URL parameter provided in encroissant://import"
        );
      case "Feedback.DeepLinkMissingPgn":
        return (
          translator.t("Feedback.DeepLinkMissingPgn", {
            defaultValue: "No PGN data found",
          }) || "No PGN data found"
        );
      case "Feedback.ChessComEventUrlNotSupported":
        return (
          translator.t("Feedback.ChessComEventUrlNotSupported", {
            defaultValue: "Event URLs not supported",
          }) || "Event URLs not supported"
        );
      case "Feedback.ChessComEventUrlNotSupportedMessage":
        return (
          translator.t("Feedback.ChessComEventUrlNotSupportedMessage", {
            defaultValue: "Event URLs cannot be imported directly. Please import the PGN instead.",
          }) || "Event URLs cannot be imported directly. Please import the PGN instead."
        );
      case "Feedback.ChessComUnsupportedUrl":
        return (
          translator.t("Feedback.ChessComUnsupportedUrl", {
            defaultValue: "Unsupported URL format",
          }) || "Unsupported URL format"
        );
      case "Feedback.ChessComUnsupportedUrlMessage":
        return (
          translator.t("Feedback.ChessComUnsupportedUrlMessage", {
            defaultValue:
              "The URL format is not recognized. Please use a direct game link like https://www.chess.com/game/live/12345",
          }) ||
          "The URL format is not recognized. Please use a direct game link like https://www.chess.com/game/live/12345"
        );
      case "Feedback.ChessComFetchFailed":
        return (
          translator.t("Feedback.ChessComFetchFailed", {
            defaultValue: "Failed to fetch Chess.com game",
          }) || "Failed to fetch Chess.com game"
        );
      case "Feedback.ChessComGameNotFound":
        return (
          translator.t("Feedback.ChessComGameNotFound", {
            ...text.params,
            interpolation: { escapeValue: false },
            defaultValue: 'Could not find game "{{url}}" on chess.com',
          }) || `Could not find game "${text.params.url}" on chess.com`
        );
      case "Feedback.ChessComInvalidResponse":
        return (
          translator.t("Feedback.ChessComInvalidResponse", {
            ...text.params,
            interpolation: { escapeValue: false },
            defaultValue: 'Invalid response for "{{url}}" on chess.com',
          }) || `Invalid response for "${text.params.url}" on chess.com`
        );
      case "Feedback.ChessComAccountFetchFailed":
        return (
          translator.t("Feedback.ChessComAccountFetchFailed", {
            defaultValue: "Failed to fetch Chess.com account",
          }) || "Failed to fetch Chess.com account"
        );
      case "Feedback.ChessComAccountNotFound":
        return (
          translator.t("Feedback.ChessComAccountNotFound", {
            ...text.params,
            interpolation: { escapeValue: false },
            defaultValue: 'Could not find account "{{username}}" on chess.com',
          }) || `Could not find account "${text.params.username}" on chess.com`
        );
      case "Feedback.ChessComAccountInvalidResponse":
        return (
          translator.t("Feedback.ChessComAccountInvalidResponse", {
            ...text.params,
            interpolation: { escapeValue: false },
            defaultValue: 'Invalid response for "{{username}}" on chess.com',
          }) || `Invalid response for "${text.params.username}" on chess.com`
        );
      case "Feedback.LichessAccountFetchFailed":
        return (
          translator.t("Feedback.LichessAccountFetchFailed", {
            defaultValue: "Failed to fetch Lichess account",
          }) || "Failed to fetch Lichess account"
        );
      case "Feedback.LichessAccountNotFound":
        return (
          translator.t("Feedback.LichessAccountNotFound", {
            ...text.params,
            interpolation: { escapeValue: false },
            defaultValue: 'Could not find account "{{username}}" on lichess.org',
          }) || `Could not find account "${text.params.username}" on lichess.org`
        );
      case "Feedback.ChessComGamesFetchFailed":
        return (
          translator.t("Feedback.ChessComGamesFetchFailed", {
            defaultValue: "Failed to fetch Chess.com games",
          }) || "Failed to fetch Chess.com games"
        );
      case "Feedback.ChessComGamesNotFound":
        return (
          translator.t("Feedback.ChessComGamesNotFound", {
            ...text.params,
            interpolation: { escapeValue: false },
            defaultValue: 'Could not find games for "{{username}}" on chess.com for {{archive}}',
          }) ||
          `Could not find games for "${text.params.username}" on chess.com for ${text.params.archive}`
        );
      case "Feedback.ErrorDetails":
        return (
          translator.t("Feedback.ErrorDetails", {
            ...text.params,
            interpolation: { escapeValue: false },
            defaultValue: "{{message}}",
          }) || text.params.message
        );
    }
  };
}

export const translateFeedbackText = createFeedbackTextTranslator(i18n);

export function createMantineFeedbackPort(
  driver: NotificationDriver = notifications,
  translate: FeedbackTranslator = translateFeedbackText,
): FeedbackPort {
  const activeIds = new Set<string>();

  const notificationData = (id: string | null, message: FeedbackMessage, updating = false) => {
    const data: NotificationData = {
      title: translate(message.title),
      message: translate(message.message),
    };
    if (id) data.id = id;
    if (message.tone === "error") data.color = "red";
    if (message.tone === "success") data.color = "green";
    if (message.tone === "loading" || updating) data.loading = message.tone === "loading";
    if (message.timeout !== undefined) data.autoClose = message.timeout;
    if (message.icon === "error") data.icon = <IconX size="1rem" />;
    if (message.icon === "success") data.icon = <IconCheck size="1rem" />;
    return data;
  };

  const show = (id: string | null, message: FeedbackMessage) => {
    if (id) activeIds.add(id);
    driver.show({
      ...notificationData(id, message),
      ...(id
        ? {
            onClose: () => {
              activeIds.delete(id);
            },
          }
        : {}),
    });
  };

  const update = (id: string, message: FeedbackMessage) => {
    if (!activeIds.has(id)) return;
    driver.update(notificationData(id, message, true));
  };

  return {
    show,
    update,
    fail(id, message) {
      const failure = { ...message, tone: "error" as const };
      if (id && activeIds.has(id)) update(id, failure);
      else show(id, failure);
    },
  };
}

const lazyNotificationDriver: NotificationDriver = {
  show(data) {
    return notifications.show(data);
  },
  update(data) {
    return notifications.update(data);
  },
};

export const mantineFeedback = createMantineFeedbackPort(lazyNotificationDriver);
