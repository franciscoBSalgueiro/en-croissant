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
import type { TreeNode } from "@/utils/treeReducer";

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
    /** Chapters whose practice start position no longer exists on Lichess. */
    startLost: string[];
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

export function pathToSans(root: TreeNode, path: number[]): string[] | null {
    const sans: string[] = [];
    let node = root;
    for (const index of path) {
        const child = node.children[index];
        if (!child?.san) return null;
        sans.push(child.san);
        node = child;
    }
    return sans;
}

export function sansToPath(root: TreeNode, sans: string[]): number[] | null {
    const path: number[] = [];
    let node = root;
    for (const san of sans) {
        const index = node.children.findIndex((c) => c.san === san);
        if (index === -1) return null;
        path.push(index);
        node = node.children[index];
    }
    return path;
}

export function setStartHeader(pgn: string, start: number[] | null): string {
    const lines = pgn.replace(/\r\n/g, "\n").split("\n");
    const withoutStart = lines.filter((line) => !/^\[Start "/.test(line));
    if (!start || start.length === 0) return withoutStart.join("\n");
    let lastHeader = -1;
    for (let i = 0; i < withoutStart.length; i++) {
        if (/^\[\w+ ".*"\]\s*$/.test(withoutStart[i])) lastHeader = i;
        else if (withoutStart[i].trim() !== "") break;
    }
    withoutStart.splice(lastHeader + 1, 0, `[Start "${JSON.stringify(start)}"]`);
    return withoutStart.join("\n");
}

/**
 * Hash of the move tree only. En Croissant rewrites files in its own PGN format
 * when saving, so comparing the file text would report changes that aren't any.
 */
async function hashTree(root: TreeNode): Promise<string> {
    const parts: string[] = [];
    for (const { position, node } of iterate(root)) {
        parts.push(`${position.join(".")}:${node.san ?? ""}`);
    }
    return hashPgn(parts.join(";"));
}

function* iterate(
    node: TreeNode,
    position: number[] = [],
): Generator<{ position: number[]; node: TreeNode }> {
    yield { position, node };
    for (let i = 0; i < node.children.length; i++) {
        yield* iterate(node.children[i], [...position, i]);
    }
}

type ParsedChapter = { chapter: LichessStudyChapter; hash: string; root: TreeNode };

async function writeChapter(
    local: LocalStudyChapter,
    { chapter, hash, root }: ParsedChapter,
    localStart: string[] | null,
): Promise<{ startLost: boolean }> {
    const start = localStart ? sansToPath(root, localStart) : null;
    const pgn = setStartHeader(chapter.pgn, start);
    await writeTextFile(local.path, pgn);
    const metadata: FileInfoMetadata = {
        ...local.metadata,
        source: {
            ...local.metadata.source,
            importedAt: Date.now(),
            pgnHash: hash,
            treeHash: await hashTree(root),
        },
    };
    await writeTextFile(local.path.replace(/\.pgn$/, ".info"), JSON.stringify(metadata));
    await syncPracticeDeck(local.path, pgn);
    return { startLost: localStart !== null && start === null };
}

async function updateTreeHash(local: LocalStudyChapter, root: TreeNode) {
    const metadata: FileInfoMetadata = {
        ...local.metadata,
        source: { ...local.metadata.source, treeHash: await hashTree(root) },
    };
    await writeTextFile(local.path.replace(/\.pgn$/, ".info"), JSON.stringify(metadata));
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
 * A practice start position set in En Croissant is kept as long as its moves
 * still exist in the updated chapter.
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
        startLost: [],
    };

    if (chapterId && chapters.length === 0) {
        result.removedOnLichess = locals
            .filter((l) => l.metadata.source.chapterId === chapterId)
            .map((l) => l.path);
        return result;
    }

    type Pending = { local: LocalStudyChapter; remote: ParsedChapter; localStart: string[] | null };
    const toWrite: Pending[] = [];
    const conflicts: Pending[] = [];
    const toCreate: ParsedChapter[] = [];

    for (const chapter of chapters) {
        const hash = await hashPgn(chapter.pgn);
        const remote: ParsedChapter = { chapter, hash, root: (await parsePGN(chapter.pgn)).root };
        const local = localById.get(chapter.chapterId);
        if (!local) {
            if (!chapterId) toCreate.push(remote);
            continue;
        }
        const { pgnHash: storedHash, treeHash: storedTreeHash } = local.metadata.source;
        if (storedHash === hash) {
            // The Lichess version is still the imported one, so its tree hash can be
            // stored for chapters imported before tree hashes existed.
            if (!storedTreeHash) await updateTreeHash(local, remote.root);
            result.unchanged.push(chapter.chapterName);
            continue;
        }

        const localText = await readTextFile(local.path);
        const localTree = await parsePGN(localText);
        const localStart = localTree.headers.start?.length
            ? pathToSans(localTree.root, localTree.headers.start)
            : null;
        const localTreeHash = await hashTree(localTree.root);
        const pending = { local, remote, localStart };

        const unmodified = storedTreeHash
            ? localTreeHash === storedTreeHash
            : storedHash !== undefined && (await hashPgn(localText)) === storedHash;
        if (unmodified || localTreeHash === (await hashTree(remote.root))) {
            toWrite.push(pending);
        } else {
            conflicts.push(pending);
        }
    }

    if (conflicts.length > 0) {
        if (await confirmOverwrite(conflicts.map((c) => c.remote.chapter.chapterName))) {
            toWrite.push(...conflicts);
        } else {
            result.skipped.push(...conflicts.map((c) => c.remote.chapter.chapterName));
        }
    }

    for (const { local, remote, localStart } of toWrite) {
        const { startLost } = await writeChapter(local, remote, localStart);
        result.updated.push(remote.chapter.chapterName);
        if (startLost) result.startLost.push(remote.chapter.chapterName);
    }

    if (toCreate.length > 0) {
        const dir =
            locals.length > 0
                ? await dirname(locals[0].path)
                : await resolve(documentDir, sanitizeFilename(studyName));
        if (!(await exists(dir))) {
            await mkdir(dir, { recursive: true });
        }
        for (const { chapter, hash, root } of toCreate) {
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
                    treeHash: await hashTree(root),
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
