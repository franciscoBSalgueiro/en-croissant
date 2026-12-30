import { dirname, join, resolve } from "@tauri-apps/api/path";
import { exists, mkdir, readDir, readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { getDefaultStore } from "jotai";
import { type FileInfoMetadata, fileInfoMetadataSchema } from "@/components/files/file";
import { syncDeck } from "@/components/files/opening";
import { deckAtomFamily } from "@/state/atoms";
import { parsePGN } from "@/utils/chess";
import { createFile } from "@/utils/files";
import {
    getLichessStudy,
    hashPgn,
    type LichessStudyChapter,
    sanitizeFilename,
} from "@/utils/lichess/study";

type StudySource = NonNullable<FileInfoMetadata["source"]>;

export type LocalStudyChapter = {
    path: string;
    metadata: FileInfoMetadata & { source: StudySource };
};

export type StudySyncResult = {
    studyName: string;
    created: string[];
    updated: string[];
    unchanged: string[];
    skipped: string[];
    removedOnLichess: string[];
};

export async function findLocalStudyChapters(
    dir: string,
    studyId: string,
): Promise<LocalStudyChapter[]> {
    const result: LocalStudyChapter[] = [];
    for (const entry of await readDir(dir)) {
        const path = await join(dir, entry.name);
        if (entry.isDirectory) {
            result.push(...(await findLocalStudyChapters(path, studyId)));
        } else if (entry.isFile && entry.name.endsWith(".info")) {
            const pgnPath = path.replace(/\.info$/, ".pgn");
            if (!(await exists(pgnPath))) continue;
            const parsed = fileInfoMetadataSchema.safeParse(
                JSON.parse(await readTextFile(path).catch(() => "null")),
            );
            const source = parsed.success ? parsed.data.source : undefined;
            if (parsed.success && source?.kind === "lichess-study" && source.studyId === studyId) {
                result.push({ path: pgnPath, metadata: { ...parsed.data, source } });
            }
        }
    }
    return result;
}

async function writeChapter(local: LocalStudyChapter, chapter: LichessStudyChapter, hash: string) {
    await writeTextFile(local.path, chapter.pgn);
    const metadata: FileInfoMetadata = {
        ...local.metadata,
        source: { ...local.metadata.source, importedAt: Date.now(), pgnHash: hash },
    };
    await writeTextFile(local.path.replace(/\.pgn$/, ".info"), JSON.stringify(metadata));
    await syncPracticeDeck(local.path, chapter.pgn);
}

// Keeps the review progress of unchanged positions; new positions become new cards.
async function syncPracticeDeck(path: string, pgn: string) {
    const store = getDefaultStore();
    const deckAtom = deckAtomFamily({ file: path, game: 0 });
    const deck = store.get(deckAtom);
    if (deck.positions.length === 0) return;
    const { root, headers } = await parsePGN(pgn);
    const { positions } = syncDeck(
        deck.positions,
        root,
        headers.orientation || "white",
        headers.start || [],
    );
    store.set(deckAtom, { ...deck, positions });
}

/**
 * Imports a Lichess study or updates its already imported chapters.
 * Chapters are matched by their Lichess chapter ID, so renaming or reordering
 * chapters on Lichess does not affect local files or practice progress.
 */
export async function syncLichessStudy({
    studyId,
    documentDir,
    token,
    chapterId,
    confirmOverwrite,
}: {
    studyId: string;
    documentDir: string;
    token?: string;
    /** Only update this chapter. New chapters are not created in this mode. */
    chapterId?: string;
    /** Called with the names of locally modified chapters that changed on Lichess. */
    confirmOverwrite: (chapterNames: string[]) => Promise<boolean>;
}): Promise<StudySyncResult> {
    const allChapters = await getLichessStudy(studyId, token);
    const chapters = chapterId ? allChapters.filter((c) => c.chapterId === chapterId) : allChapters;
    const locals = await findLocalStudyChapters(documentDir, studyId);
    const localById = new Map(locals.map((l) => [l.metadata.source.chapterId, l]));
    const studyName = allChapters[0]?.studyName ?? studyId;

    const result: StudySyncResult = {
        studyName,
        created: [],
        updated: [],
        unchanged: [],
        skipped: [],
        removedOnLichess: [],
    };

    if (chapterId && chapters.length === 0) {
        result.removedOnLichess = locals
            .filter((l) => l.metadata.source.chapterId === chapterId)
            .map((l) => l.path);
        return result;
    }

    const toWrite: { local: LocalStudyChapter; chapter: LichessStudyChapter; hash: string }[] = [];
    const conflicts: typeof toWrite = [];
    const toCreate: { chapter: LichessStudyChapter; hash: string }[] = [];

    for (const chapter of chapters) {
        const remoteHash = await hashPgn(chapter.pgn);
        const local = localById.get(chapter.chapterId);
        if (!local) {
            if (!chapterId) toCreate.push({ chapter, hash: remoteHash });
            continue;
        }
        const storedHash = local.metadata.source.pgnHash;
        if (storedHash === remoteHash) {
            result.unchanged.push(chapter.chapterName);
            continue;
        }
        const localHash = await hashPgn(await readTextFile(local.path));
        if (localHash === remoteHash) {
            // Content is already identical, only refresh the stored hash.
            toWrite.push({ local, chapter, hash: remoteHash });
        } else if (storedHash && localHash === storedHash) {
            toWrite.push({ local, chapter, hash: remoteHash });
        } else {
            conflicts.push({ local, chapter, hash: remoteHash });
        }
    }

    if (conflicts.length > 0) {
        if (await confirmOverwrite(conflicts.map((c) => c.chapter.chapterName))) {
            toWrite.push(...conflicts);
        } else {
            result.skipped.push(...conflicts.map((c) => c.chapter.chapterName));
        }
    }

    for (const { local, chapter, hash } of toWrite) {
        await writeChapter(local, chapter, hash);
        result.updated.push(chapter.chapterName);
    }

    if (toCreate.length > 0) {
        const dir =
            locals.length > 0
                ? await dirname(locals[0].path)
                : await resolve(documentDir, sanitizeFilename(studyName));
        if (!(await exists(dir))) {
            await mkdir(dir, { recursive: true });
        }
        for (const { chapter, hash } of toCreate) {
            const created = await createFile({
                filename: sanitizeFilename(chapter.chapterName),
                filetype: "repertoire",
                pgn: chapter.pgn,
                dir,
                source: {
                    kind: "lichess-study",
                    studyId,
                    chapterId: chapter.chapterId,
                    importedAt: Date.now(),
                    pgnHash: hash,
                },
            });
            if (created.isErr) result.skipped.push(chapter.chapterName);
            else result.created.push(chapter.chapterName);
        }
    }

    if (!chapterId) {
        const remoteIds = new Set(allChapters.map((c) => c.chapterId));
        result.removedOnLichess = locals
            .filter((l) => !remoteIds.has(l.metadata.source.chapterId))
            .map((l) => l.path);
    }

    return result;
}
