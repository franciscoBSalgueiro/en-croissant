import { atom } from "jotai/vanilla";
import { atomWithStorage } from "jotai/vanilla/utils";
import type { RecentFileInput, RecentFileRecord } from "@/application/recent-files/RecentFilesPort";
import { recordRecentFile } from "@/application/recent-files/recordRecentFile";

export const recentFilesAtom = atomWithStorage<RecentFileRecord[]>("recent-files", []);

export const addRecentFileAtom = atom(null, (get, set, file: RecentFileInput) => {
    set(recentFilesAtom, recordRecentFile(get(recentFilesAtom), file, Date.now()));
});
