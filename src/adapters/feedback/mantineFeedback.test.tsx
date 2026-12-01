import { afterEach, describe, expect, it, vi } from "vitest";
import { createInstance } from "i18next";
import { createFeedbackTextTranslator, createMantineFeedbackPort } from "./mantineFeedback";
import { feedback } from "@/application/feedback/feedback";

const makeDriver = () => ({ show: vi.fn(), update: vi.fn() });
const translate = (text: { key: string; params?: Record<string, string> }) =>
  `${text.key}${text.params ? `:${JSON.stringify(text.params)}` : ""}`;

afterEach(() => vi.restoreAllMocks());

describe("Mantine feedback adapter", () => {
  it("keeps correlation IDs and translates loading lifecycle and parameters", () => {
    const driver = makeDriver();
    const port = createMantineFeedbackPort(driver, translate);

    port.show("importing-game-link", feedback.importingGame("https://example.test/game"));

    expect(driver.show).toHaveBeenCalledOnce();
    expect(driver.show.mock.calls[0][0]).toMatchObject({
      id: "importing-game-link",
      title: "Feedback.ImportingGame",
      message: 'Feedback.LoadingGameFrom:{"url":"https://example.test/game"}',
      loading: true,
      autoClose: false,
    });
  });

  it("updates a correlated notification and clears loading on success", () => {
    const driver = makeDriver();
    const port = createMantineFeedbackPort(driver, translate);
    port.show("importing-game-link", feedback.importingGame("url"));
    port.update("importing-game-link", feedback.importSuccessful());

    expect(driver.update).toHaveBeenCalledOnce();
    expect(driver.update.mock.calls[0][0]).toMatchObject({
      id: "importing-game-link",
      title: "Feedback.ImportSuccessful",
      message: "Feedback.ImportSuccessfulMessage",
      color: "green",
      loading: false,
      autoClose: 3000,
    });
  });

  it("shows a failure if its correlated notification was never created", () => {
    const driver = makeDriver();
    const port = createMantineFeedbackPort(driver, translate);
    port.fail("importing-game-link", feedback.importFailed("network unavailable", true));

    expect(driver.update).not.toHaveBeenCalled();
    expect(driver.show).toHaveBeenCalledOnce();
    expect(driver.show.mock.calls[0][0]).toMatchObject({
      id: "importing-game-link",
      title: "Feedback.ImportFailed",
      message: 'Feedback.ErrorDetails:{"message":"network unavailable"}',
      color: "red",
      autoClose: 5000,
    });
  });

  it("maps semantic icons to Mantine notification icons", () => {
    const driver = makeDriver();
    const port = createMantineFeedbackPort(driver, translate);
    port.show("icon-check", {
      ...feedback.importFailed("failure", false),
      icon: "error",
    });

    expect(driver.show.mock.calls[0][0].icon).toBeTruthy();
  });

  it("preserves raw URL and error interpolation characters", async () => {
    const instance = createInstance();
    await instance.init({
      lng: "en-US",
      keySeparator: false,
      resources: {
        "en-US": {
          translation: {
            "Feedback.ErrorDetails": "{{message}}",
            "Feedback.LoadingGameFrom": "Loading game from {{url}}...",
          },
        },
      },
    });
    const translateI18n = createFeedbackTextTranslator(instance);

    expect(translateI18n({ key: "Feedback.ErrorDetails", params: { message: "a&b<c>" } })).toBe(
      "a&b<c>",
    );
    expect(
      translateI18n({
        key: "Feedback.LoadingGameFrom",
        params: { url: "https://example.test/?a=1&b=<game>" },
      }),
    ).toBe("Loading game from https://example.test/?a=1&b=<game>...");
  });

  it("keeps provider account strings unescaped", async () => {
    const instance = createInstance();
    await instance.init({
      lng: "en-US",
      keySeparator: false,
      resources: {
        "en-US": {
          translation: {
            "Feedback.ChessComAccountNotFound":
              'Could not find account "{{username}}" on chess.com',
            "Feedback.LichessAccountNotFound":
              'Could not find account "{{username}}" on lichess.org',
          },
        },
      },
    });
    const translateI18n = createFeedbackTextTranslator(instance);
    expect(
      translateI18n({
        key: "Feedback.ChessComAccountNotFound",
        params: { username: "a&b<c>" },
      }),
    ).toBe('Could not find account "a&b<c>" on chess.com');
    expect(
      translateI18n({
        key: "Feedback.LichessAccountNotFound",
        params: { username: "a&b<c>" },
      }),
    ).toBe('Could not find account "a&b<c>" on lichess.org');
  });

  it("maps semantic icons to Mantine notification icons", () => {
    const driver = makeDriver();
    const port = createMantineFeedbackPort(driver, translate);
    port.show("icon-check", {
      ...feedback.importFailed("failure", false),
      icon: "error",
    });

    expect(driver.show.mock.calls[0][0].icon).toBeTruthy();
  });

  it("does not update an unknown ID when a non-failure update arrives", () => {
    const driver = makeDriver();
    const port = createMantineFeedbackPort(driver, translate);
    port.update("unknown", feedback.importSuccessful());

    expect(driver.show).not.toHaveBeenCalled();
    expect(driver.update).not.toHaveBeenCalled();
  });
});
