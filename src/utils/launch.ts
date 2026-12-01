import { error } from "@tauri-apps/plugin-log";
import type { getDefaultStore } from "jotai";
import { CommandError } from "@/application/errors";
import { feedback } from "@/application/feedback/feedback";
import { importDeepLink } from "@/application/feedback/importDeepLink";
import { mantineFeedback } from "@/adapters/feedback/mantineFeedback";
import { parsePGN } from "./chess";
import { openFileCommandLine } from "./files";
import { getGameFromUrl } from "./import";
import { createTab, type Tab } from "./tabs";
import { getGameName } from "./treeReducer";

export async function openCommandLineFile(
    file: string,
    store: ReturnType<typeof getDefaultStore>,
    navigateToBoard: () => Promise<unknown>,
) {
    if (/^encroissant:/i.test(file)) return;
    try {
        await openFileCommandLine(file, store);
        await navigateToBoard();
    } catch (e) {
        if (e instanceof CommandError) {
            error(e.rawMessage);
            mantineFeedback.show(null, feedback.genericError(e.rawMessage));
        }
        const cause = e instanceof CommandError ? `Error: ${e.rawMessage}` : String(e);
        error(`Failed to open command-line file: ${file} - ${cause}`);
        mantineFeedback.fail(
            null,
            feedback.commandLineOpenFailed(e instanceof Error ? e.message : String(e)),
        );
    }
}

export const handleDeepLink = async (
    urlStr: string,
    setTabs: React.Dispatch<React.SetStateAction<Tab[]>>,
    setActiveTab: React.Dispatch<React.SetStateAction<string | null>>,
    navigateToBoard: () => Promise<unknown>,
) => {
    await importDeepLink(urlStr, {
        feedback: mantineFeedback,
        logError: error,
        getGameFromUrl,
        parsePGN,
        getGameName: (headers) => getGameName(headers),
        publishTab: ({ tab, pgn }) => createTab({ tab, setTabs, setActiveTab, pgn }),
        navigateToBoard,
    });
};
