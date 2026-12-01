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
