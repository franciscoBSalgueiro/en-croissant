import type { RecentFilesPort } from "@/application/recent-files/RecentFilesPort";
import type { PgnLexer } from "@/application/pgn/types";
import { parsePgnTokens } from "@/domain/pgn";
import { getGameName } from "@/domain/tree";
import type { FileMetadata } from "./types";
import type { TabPublicationPort, TabSessionStore } from "@/application/tabs/ports";

export interface FileReaderPort {
    countGames(path: string): Promise<number>;
    readGames(path: string, from: number, to: number): Promise<string[]>;
    isTempPath(path: string): Promise<boolean>;
}

export interface OpenFileInput {
    file: string | FileMetadata;
    gameNumber?: number;
    pgn?: string;
}

export interface OpenFileDependencies {
    files: FileReaderPort;
    lexer: PgnLexer;
    sessions: TabSessionStore;
    tabs: TabPublicationPort;
    recentFiles: RecentFilesPort;
    newId(): string;
}

export async function openFile(input: OpenFileInput, deps: OpenFileDependencies): Promise<string> {
    const gameNumber = input.gameNumber ?? 0;
    let fileInfo: FileMetadata;
    let pgn = input.pgn;
    let isTempOrigin: boolean;
    let tabName: string;
    let recentName: string;

    if (typeof input.file === "string") {
        const path = input.file;
        const count = await deps.files.countGames(path);
        isTempOrigin = await deps.files.isTempPath(path);
        if (pgn === undefined) pgn = (await deps.files.readGames(path, gameNumber, gameNumber))[0];
        fileInfo = {
            type: "file",
            name: path,
            path,
            numGames: count,
            metadata: { tags: [], type: "game" },
            lastModified: Date.now(),
        };
        if (pgn) {
            const tokens = await deps.lexer.lex(pgn);
            const namedTree = parsePgnTokens(tokens);
            tabName = getGameName(namedTree.headers);
            recentName = tabName;
        } else {
            tabName = path;
            recentName = path;
        }
    } else {
        fileInfo = input.file;
        isTempOrigin = await deps.files.isTempPath(fileInfo.path);
        if (pgn === undefined)
            pgn = (await deps.files.readGames(fileInfo.path, gameNumber, gameNumber))[0];
        tabName = fileInfo.name || "Untitled";
        recentName = tabName;
    }

    const id = deps.newId();
    const tree = parsePgnTokens(await deps.lexer.lex(pgn || ""));
    deps.sessions.seed(id, tree);
    const tab = {
        name: tabName,
        value: id,
        type: "analysis" as const,
        gameOrigin: {
            kind: isTempOrigin ? ("temp_file" as const) : ("file" as const),
            file: fileInfo,
            gameNumber,
        },
    };
    deps.tabs.publish(tab);
    deps.tabs.activate(id);

    if (fileInfo.metadata.type === "repertoire") deps.tabs.selectPractice(id);

    await deps.recentFiles.add({
        name: recentName,
        path: fileInfo.path,
        type: fileInfo.metadata.type,
    });
    return id;
}
