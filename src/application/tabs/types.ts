import type { FileMetadata } from "@/application/files/types";

export type TabType = "new" | "play" | "analysis" | "puzzles";

export type GameOrigin =
    | { kind: "none" }
    | { kind: "file"; file: FileMetadata; gameNumber: number }
    | { kind: "temp_file"; file: FileMetadata; gameNumber: number }
    | { kind: "database"; database: string; gameId: number };

export interface Tab {
    name: string;
    value: string;
    type: TabType;
    gameOrigin: GameOrigin;
}
