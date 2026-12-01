import { notifications } from "@mantine/notifications";
import { error } from "@tauri-apps/plugin-log";
import { createStore, Provider } from "jotai";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { commands } from "@/bindings";
import { currentGameStateAtom } from "@/state/atoms";
import { createTreeStore } from "@/state/store/tree";
import { useStartGame } from "./useStartGame";

vi.mock("@tauri-apps/plugin-log", () => ({
  error: vi.fn<typeof error>(),
}));

it("logs the backend error and shows a red notification when a game fails to start", async () => {
  const message = "Could not start engine: executable not found";
  const startCommand = vi
    .spyOn(commands, "startGame")
    .mockResolvedValue({ status: "error", error: message });
  const show = vi.spyOn(notifications, "show").mockReturnValue("start-error");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

  const state = createStore();
  const tree = createTreeStore();
  const setClocks = vi.fn<Parameters<typeof useStartGame>[1]>();
  const container = document.createElement("div");
  const root = createRoot(container);

  function Harness() {
    const startGame = useStartGame(tree, setClocks);
    return (
      <button type="button" onClick={() => void startGame()}>
        Start game
      </button>
    );
  }

  try {
    await act(async () => {
      root.render(
        <Provider store={state}>
          <Harness />
        </Provider>,
      );
    });
    await act(async () => {
      container.querySelector("button")?.click();
    });

    expect(startCommand).toHaveBeenCalledOnce();
    expect(error).toHaveBeenCalledExactlyOnceWith(message);
    expect(show).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ title: "Error", message, color: "red" }),
    );
    expect(state.get(currentGameStateAtom)).toBe("settingUp");
    expect(setClocks).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});
