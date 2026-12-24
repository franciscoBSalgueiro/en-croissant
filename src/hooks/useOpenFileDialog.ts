import { useNavigate } from "@tanstack/react-router";
import { open } from "@tauri-apps/plugin-dialog";
import { useSetAtom } from "jotai";
import { useCallback } from "react";
import { activeTabAtom, tabsAtom } from "@/state/atoms";
import { openFile } from "@/utils/files";

export function useOpenFileDialog() {
    const navigate = useNavigate();
    const setTabs = useSetAtom(tabsAtom);
    const setActiveTab = useSetAtom(activeTabAtom);

    return useCallback(async () => {
        const selected = await open({
            multiple: false,
            filters: [{ name: "PGN file", extensions: ["pgn"] }],
        });
        if (typeof selected === "string") {
            navigate({ to: "/" });
            openFile(selected, setTabs, setActiveTab);
        }
    }, [navigate, setActiveTab, setTabs]);
}
