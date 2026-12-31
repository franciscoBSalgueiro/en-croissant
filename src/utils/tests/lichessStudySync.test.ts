import { beforeEach, describe, expect, test, vi } from "vitest";

const fsMock = vi.hoisted(() => ({ files: new Map<string, string>() }));
const httpMock = vi.hoisted(() => ({ body: "" }));
const deckMock = vi.hoisted(() => ({ positions: [] as { fen: string }[], synced: false }));

vi.mock("@tauri-apps/plugin-http", () => ({
    fetch: vi.fn(async () => ({ ok: true, status: 200, text: async () => httpMock.body })),
}));

vi.mock("@tauri-apps/api/path", () => ({
    join: async (...parts: string[]) => parts.join("/"),
    resolve: async (...parts: string[]) => parts.join("/"),
    dirname: async (p: string) => p.slice(0, p.lastIndexOf("/")),
}));

vi.mock("@tauri-apps/plugin-fs", () => ({
    exists: async (p: string) =>
        fsMock.files.has(p) || [...fsMock.files.keys()].some((k) => k.startsWith(`${p}/`)),
    mkdir: async () => {},
    readTextFile: async (p: string) => {
        const content = fsMock.files.get(p);
        if (content === undefined) throw new Error(`not found: ${p}`);
        return content;
    },
    writeTextFile: async (p: string, content: string) => {
        fsMock.files.set(p, content);
    },
    readDir: async (dir: string) => {
        const names = new Map<string, boolean>();
        for (const key of fsMock.files.keys()) {
            if (!key.startsWith(`${dir}/`)) continue;
            const rest = key.slice(dir.length + 1);
            const [name, ...sub] = rest.split("/");
            names.set(name, sub.length > 0);
        }
        return [...names].map(([name, isDirectory]) => ({
            name,
            isDirectory,
            isFile: !isDirectory,
            isSymlink: false,
        }));
    },
}));

vi.mock("@/utils/files", () => ({
    createFile: async ({
        filename,
        pgn,
        dir,
        source,
    }: {
        filename: string;
        pgn: string;
        dir: string;
        source: unknown;
    }) => {
        const path = `${dir}/${filename}.pgn`;
        if (fsMock.files.has(path)) return { isErr: true, error: new Error("exists") };
        fsMock.files.set(path, pgn);
        fsMock.files.set(
            path.replace(".pgn", ".info"),
            JSON.stringify({ type: "repertoire", tags: [], source }),
        );
        return { isErr: false, value: {} };
    },
}));

vi.mock("@/state/atoms", () => ({ deckAtomFamily: () => "deck" }));

vi.mock("@/utils/chess", async () => {
    const { parsePgn } = await import("chessops/pgn");
    type Node = { san: string | null; children: Node[] };
    const convert = (n: { data?: { san: string }; children: unknown[] }): Node => ({
        san: n.data?.san ?? null,
        children: (n.children as (typeof n)[]).map(convert),
    });
    return {
        parsePGN: async (pgn: string) => {
            const game = parsePgn(pgn)[0];
            const start = game.headers.get("Start");
            return {
                root: convert(game.moves as never),
                headers: {
                    orientation: game.headers.get("Orientation") ?? "white",
                    start: start ? JSON.parse(start) : undefined,
                },
            };
        },
    };
});

vi.mock("@/components/files/opening", () => ({
    syncDeck: (positions: unknown[]) => ({ positions, added: 0, removed: 0 }),
}));

vi.mock("jotai", async (importOriginal) => ({
    ...(await importOriginal<typeof import("jotai")>()),
    getDefaultStore: () => ({
        get: () => ({ positions: deckMock.positions, logs: [] }),
        set: () => {
            deckMock.synced = true;
        },
    }),
}));

import { hashPgn } from "../lichess/study";
import { syncLichessStudy } from "../lichess/studySync";

const DOCS = "/docs";

function chapter(id: string, name: string, moves: string) {
    return `[Event "Rep: ${name}"]
[StudyName "Rep"]
[ChapterName "${name}"]
[ChapterURL "https://lichess.org/study/AbCd1234/${id}"]
[Orientation "white"]

${moves} *
`;
}

function study(...chapters: string[]) {
    return chapters.join("\n\n");
}

async function sync(confirm = false) {
    const confirmOverwrite = vi.fn(async () => confirm);
    const result = await syncLichessStudy({
        studyId: "AbCd1234",
        documentDir: DOCS,
        confirmOverwrite,
    });
    return { result, confirmOverwrite };
}

describe("syncLichessStudy", () => {
    beforeEach(() => {
        fsMock.files.clear();
        deckMock.positions = [];
        deckMock.synced = false;
    });

    test("imports all chapters into a study folder", async () => {
        httpMock.body = study(
            chapter("Chap0001", "Italian", "1. e4 e5"),
            chapter("Chap0002", "Scotch", "1. e4 e5 2. Nf3"),
        );
        const { result } = await sync();
        expect(result.created).toEqual(["Italian", "Scotch"]);
        expect(fsMock.files.has("/docs/Rep/Italian.pgn")).toBe(true);
        const info = JSON.parse(fsMock.files.get("/docs/Rep/Italian.info")!);
        expect(info.source.chapterId).toBe("Chap0001");
        expect(info.source.pgnHash).toBe(await hashPgn(chapter("Chap0001", "Italian", "1. e4 e5")));
    });

    test("updates unmodified chapters and survives reordering and renaming", async () => {
        httpMock.body = study(
            chapter("Chap0001", "Italian", "1. e4 e5"),
            chapter("Chap0002", "Scotch", "1. e4 e5 2. Nf3"),
        );
        await sync();

        httpMock.body = study(
            chapter("Chap0002", "Scotch", "1. e4 e5 2. Nf3"),
            chapter("Chap0001", "Italian Game", "1. e4 e5 2. Nf3 Nc6"),
        );
        const { result, confirmOverwrite } = await sync();
        expect(result.updated).toEqual(["Italian Game"]);
        expect(result.unchanged).toEqual(["Scotch"]);
        expect(confirmOverwrite).not.toHaveBeenCalled();
        expect(fsMock.files.get("/docs/Rep/Italian.pgn")).toContain("2. Nf3 Nc6");
    });

    test("asks before overwriting local changes", async () => {
        httpMock.body = study(chapter("Chap0001", "Italian", "1. e4 e5"));
        await sync();
        fsMock.files.set(
            "/docs/Rep/Italian.pgn",
            chapter("Chap0001", "Italian", "1. e4 e5 2. Bc4"),
        );

        httpMock.body = study(chapter("Chap0001", "Italian", "1. e4 e5 2. Nf3"));
        const declined = await sync(false);
        expect(declined.confirmOverwrite).toHaveBeenCalledWith(["Italian"]);
        expect(declined.result.skipped).toEqual(["Italian"]);
        expect(fsMock.files.get("/docs/Rep/Italian.pgn")).toContain("2. Bc4");

        const accepted = await sync(true);
        expect(accepted.result.updated).toEqual(["Italian"]);
        expect(fsMock.files.get("/docs/Rep/Italian.pgn")).toContain("2. Nf3");
    });

    test("keeps chapters removed on Lichess and adds new ones to the same folder", async () => {
        httpMock.body = study(chapter("Chap0001", "Italian", "1. e4 e5"));
        await sync();

        httpMock.body = study(chapter("Chap0003", "Ruy Lopez", "1. e4 e5 2. Nf3 Nc6 3. Bb5"));
        const { result } = await sync();
        expect(result.created).toEqual(["Ruy Lopez"]);
        expect(result.removedOnLichess).toEqual(["/docs/Rep/Italian.pgn"]);
        expect(fsMock.files.has("/docs/Rep/Italian.pgn")).toBe(true);
        expect(fsMock.files.has("/docs/Rep/Ruy Lopez.pgn")).toBe(true);
    });

    test("syncs an existing practice deck after updating", async () => {
        httpMock.body = study(chapter("Chap0001", "Italian", "1. e4 e5"));
        await sync();
        deckMock.positions = [{ fen: "x" }];

        httpMock.body = study(chapter("Chap0001", "Italian", "1. e4 e5 2. Nf3"));
        await sync();
        expect(deckMock.synced).toBe(true);
    });

    test("fails if a chapter cannot be identified", async () => {
        httpMock.body = `[Event "x"]\n[ChapterName "No URL"]\n\n1. e4 *\n`;
        await expect(sync()).rejects.toThrow(/ChapterURL/);
        expect(fsMock.files.size).toBe(0);
    });

    // Simulates En Croissant's autosave: own header set and formatting plus a Start header.
    function savedByEnCroissant(moves: string, start: number[]) {
        return `[Event "Rep: Italian"]\n[Site "?"]\n[Start "${JSON.stringify(start)}"]\n[Orientation "white"]\n\n${moves} *\n\n`;
    }

    test("keeps the start position by its moves when variations are reordered", async () => {
        httpMock.body = study(chapter("Chap0001", "Italian", "1. e4 e5 (1... c5 2. Nf3) 2. Nf3"));
        await sync();
        // Start at 1. e4 c5 2. Nf3
        fsMock.files.set(
            "/docs/Rep/Italian.pgn",
            savedByEnCroissant("1. e4 e5 ( 1... c5 2. Nf3 ) 2. Nf3", [0, 1, 0]),
        );

        httpMock.body = study(
            chapter("Chap0001", "Italian", "1. e4 e6 (1... e5 2. Nf3) (1... c5 2. Nf3 d6)"),
        );
        const { result, confirmOverwrite } = await sync();
        expect(confirmOverwrite).not.toHaveBeenCalled();
        expect(result.updated).toEqual(["Italian"]);
        expect(result.startLost).toEqual([]);
        const pgn = fsMock.files.get("/docs/Rep/Italian.pgn")!;
        expect(pgn).toContain('[Start "[0,2,0]"]');
        expect(pgn).toContain("2. Nf3 d6");
        expect(pgn.indexOf("[Start")).toBeLessThan(pgn.indexOf("1. e4"));
    });

    test("removes the start position if its moves no longer exist", async () => {
        httpMock.body = study(chapter("Chap0001", "Italian", "1. e4 e5 (1... c5 2. Nf3) 2. Nf3"));
        await sync();
        fsMock.files.set(
            "/docs/Rep/Italian.pgn",
            savedByEnCroissant("1. e4 e5 ( 1... c5 2. Nf3 ) 2. Nf3", [0, 1, 0]),
        );

        httpMock.body = study(chapter("Chap0001", "Italian", "1. e4 e5 2. Nf3 Nc6"));
        const { result } = await sync();
        expect(result.startLost).toEqual(["Italian"]);
        expect(fsMock.files.get("/docs/Rep/Italian.pgn")).not.toContain("[Start");
    });

    test("stores the tree hash for chapters imported without one", async () => {
        const pgn = chapter("Chap0001", "Italian", "1. e4 e5");
        httpMock.body = study(pgn);
        await sync();
        const infoPath = "/docs/Rep/Italian.info";
        const info = JSON.parse(fsMock.files.get(infoPath)!);
        delete info.source.treeHash;
        fsMock.files.set(infoPath, JSON.stringify(info));

        await sync();
        expect(JSON.parse(fsMock.files.get(infoPath)!).source.treeHash).toBeTruthy();
    });
});
