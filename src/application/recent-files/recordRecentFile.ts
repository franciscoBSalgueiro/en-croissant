import type { RecentFileInput, RecentFileRecord } from "./RecentFilesPort";

export const MAX_RECENT_FILES = 10;

export function recordRecentFile(
    current: readonly RecentFileRecord[],
    file: RecentFileInput,
    lastOpened: number,
): RecentFileRecord[] {
    const samePathRemoved = current.filter((entry) => entry.path !== file.path);
    return [{ ...file, lastOpened }, ...samePathRemoved].slice(0, MAX_RECENT_FILES);
}
