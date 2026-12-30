import { describe, expect, test, vi } from "vitest";

vi.mock("@tauri-apps/plugin-http", () => ({ fetch: vi.fn() }));

import { parseLichessStudyId, sanitizeFilename, splitLichessStudyPgn } from "../lichess/study";

const STUDY_PGN = `[Event "Repertoire: Sicilian"]
[StudyName "Repertoire"]
[ChapterName "Sicilian"]
[ChapterURL "https://lichess.org/study/AbCd1234/Chap0001"]
[Orientation "black"]

1. e4 c5 (1... e5 2. Nf3) 2. Nf3 *


[Event "Repertoire: French"]
[StudyName "Repertoire"]
[ChapterName "French"]
[ChapterURL "https://lichess.org/study/AbCd1234/Chap0002"]
[Orientation "black"]

1. e4 e6 *
`;

describe("lichess study", () => {
    test("parses study ids from urls", () => {
        expect(parseLichessStudyId("AbCd1234")).toBe("AbCd1234");
        expect(parseLichessStudyId("https://lichess.org/study/AbCd1234")).toBe("AbCd1234");
        expect(parseLichessStudyId("https://lichess.org/study/AbCd1234/Chap0001#3")).toBe(
            "AbCd1234",
        );
        expect(parseLichessStudyId("https://lichess.org/abc")).toBeNull();
    });

    test("splits a study into chapters", () => {
        const chapters = splitLichessStudyPgn(STUDY_PGN, "AbCd1234");
        expect(chapters).toHaveLength(2);
        expect(chapters[0]).toMatchObject({
            studyName: "Repertoire",
            chapterName: "Sicilian",
            chapterId: "Chap0001",
        });
        expect(chapters[0].pgn).toContain("(1... e5 2. Nf3)");
        expect(chapters[1].chapterId).toBe("Chap0002");
        expect(chapters[1].pgn.startsWith("[Event")).toBe(true);
    });

    test("sanitizes filenames", () => {
        expect(sanitizeFilename('a/b:c*  "d"')).toBe("a_b_c_ _d_");
    });
});
