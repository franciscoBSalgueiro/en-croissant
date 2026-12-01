import type { Tab } from "@/utils/tabs";
import { notifications } from "@mantine/notifications";
import { error } from "@tauri-apps/plugin-log";
import { afterEach, expect, test, vi } from "vitest";
import { openCommandLineFile } from "@/utils/launch";
import { unwrap } from "@/utils/unwrap";

const mocks = vi.hoisted(() => ({
    openFile: vi.fn(),
    show: vi.fn(),
    logError: vi.fn(),
}));

vi.mock("@/utils/files", () => ({ openFile: mocks.openFile }));
vi.mock("@mantine/notifications", () => ({ notifications: { show: mocks.show } }));
vi.mock("@tauri-apps/plugin-log", () => ({ error: mocks.logError }));

afterEach(() => vi.resetAllMocks());

test("CLI open preserves the raw unwrap error toast before its catch notification", async () => {
    mocks.openFile.mockImplementation(async () => {
        unwrap({ status: "error", error: "backend exploded" });
    });
    const setTabs = vi.fn<React.Dispatch<React.SetStateAction<Tab[]>>>();
    const setActiveTab = vi.fn<React.Dispatch<React.SetStateAction<string | null>>>();
    const navigateToBoard = vi.fn(async () => undefined);

    await openCommandLineFile("/tmp/game.pgn", setTabs, setActiveTab, navigateToBoard);

    expect(mocks.show).toHaveBeenCalledTimes(2);
    expect(mocks.show.mock.calls[0][0]).toMatchObject({
        title: "Error",
        message: "backend exploded",
        color: "red",
    });
    expect(mocks.show.mock.calls[1][0]).toEqual({
        title: "Failed to open file",
        message: "backend exploded",
        color: "red",
    });
    expect(mocks.show.mock.invocationCallOrder[0]).toBeLessThan(
        mocks.show.mock.invocationCallOrder[1],
    );
    expect(mocks.logError.mock.calls.map(([message]) => message)).toEqual([
        "backend exploded",
        "Failed to open command-line file: /tmp/game.pgn - Error: backend exploded",
    ]);
    expect(navigateToBoard).not.toHaveBeenCalled();
    expect(notifications.show).toBe(mocks.show);
    expect(error).toBe(mocks.logError);
});

test("navigation failure after CLI publication keeps the tab and shows the CLI failure notification", async () => {
    let tabs: Tab[] = [];
    const setTabs: React.Dispatch<React.SetStateAction<Tab[]>> = (update) => {
        tabs = typeof update === "function" ? update(tabs) : update;
    };
    const setActiveTab = vi.fn<React.Dispatch<React.SetStateAction<string | null>>>();
    mocks.openFile.mockImplementation(async (_file, updateTabs) => {
        updateTabs((prev: Tab[]) => [
            ...prev,
            {
                name: "CLI game",
                value: "published",
                type: "analysis",
                gameOrigin: { kind: "none" },
            },
        ]);
        return "published";
    });
    const navigateToBoard = vi.fn(async () => {
        throw new Error("route failed");
    });

    await openCommandLineFile("/tmp/game.pgn", setTabs, setActiveTab, navigateToBoard);

    expect(tabs).toHaveLength(1);
    expect(tabs[0].value).toBe("published");
    expect(mocks.show).toHaveBeenCalledExactlyOnceWith({
        title: "Failed to open file",
        message: "route failed",
        color: "red",
    });
});
