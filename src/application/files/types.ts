export type FileType = "repertoire" | "game" | "tournament" | "puzzle" | "other";

export interface FileInfoMetadata {
    type: FileType;
    tags: string[];
}

export interface FileMetadata {
    type: "file";
    name: string;
    path: string;
    numGames: number;
    metadata: FileInfoMetadata;
    lastModified: number;
}
