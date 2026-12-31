import { fetch } from "@tauri-apps/plugin-http";
import { apiHeaders } from "@/utils/http";

export type LichessStudyChapter = {
    studyId: string;
    chapterId: string;
    studyName: string;
    chapterName: string;
    pgn: string;
};

const STUDY_ID_REGEX = /^[a-zA-Z0-9]{8}$/;

export function parseLichessStudyId(input: string): string | null {
    const trimmed = input.trim();
    if (STUDY_ID_REGEX.test(trimmed)) return trimmed;
    const match = trimmed.match(/lichess\.org\/study\/([a-zA-Z0-9]{8})/);
    return match ? match[1] : null;
}

function getHeader(pgn: string, name: string): string | undefined {
    return pgn.match(new RegExp(`^\\[${name} "(.*)"\\]\\s*$`, "m"))?.[1];
}

export function splitLichessStudyPgn(pgn: string, studyId: string): LichessStudyChapter[] {
    return pgn
        .replace(/\r\n/g, "\n")
        .split(/\n\s*\n(?=\[Event )/)
        .map((chunk) => chunk.trim())
        .filter((chunk) => chunk.length > 0)
        .map((chunk) => {
            const chapterUrl = getHeader(chunk, "ChapterURL") ?? "";
            const chapterId = chapterUrl.match(/study\/[a-zA-Z0-9]{8}\/([a-zA-Z0-9]{8})/)?.[1];
            const chapterName = getHeader(chunk, "ChapterName") ?? "";
            if (!chapterId) {
                throw new Error(
                    `Chapter "${chapterName}" has no valid ChapterURL header and cannot be identified reliably.`,
                );
            }
            return {
                studyId,
                chapterId,
                studyName: getHeader(chunk, "StudyName") ?? studyId,
                chapterName: chapterName || chapterId,
                pgn: `${chunk}\n`,
            };
        });
}

export async function hashPgn(pgn: string): Promise<string> {
    const normalized = pgn.replace(/\r\n/g, "\n").trim();
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
    return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
}

export async function getLichessStudy(
    studyId: string,
    token?: string,
): Promise<LichessStudyChapter[]> {
    const url = `https://lichess.org/api/study/${studyId}.pgn?clocks=false&comments=true&variations=true`;
    const res = await fetch(url, {
        headers: apiHeaders(token ? { Authorization: `Bearer ${token}` } : undefined),
    });
    if (res.status === 404 || res.status === 403) {
        throw new Error(
            token
                ? "Study not found or not accessible. Try logging in to Lichess again to grant study access."
                : "Study not found or private. Log in to Lichess to import private studies.",
        );
    }
    if (!res.ok) {
        throw new Error(`Failed to fetch Lichess study: ${res.status} ${res.statusText}`);
    }
    return splitLichessStudyPgn(await res.text(), studyId);
}

export function sanitizeFilename(name: string): string {
    return name
        .replace(/[\\/:*?"<>|]/g, "_")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 100);
}
