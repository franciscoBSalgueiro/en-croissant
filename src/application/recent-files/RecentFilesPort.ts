import type { FileType } from "@/application/files/types";

export type RecentFileType = FileType;

export type RecentFileInput = {
    name: string;
    path: string;
    type: RecentFileType;
};

export type RecentFileRecord = RecentFileInput & {
    lastOpened: number;
};

export interface RecentFilesPort {
    add(file: RecentFileInput): void | Promise<void>;
}
