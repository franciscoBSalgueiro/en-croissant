import { copyFile } from "@tauri-apps/plugin-fs";
import type { EngineOption } from "@/bindings";
import { commands } from "@/bindings";
import type { FileMetadata } from "@/components/files/file";
import { runReport, type ReportOutcome } from "@/state/store/reports";
import { createTreeStore } from "@/state/store/tree";
import type { ReportSettings } from "@/components/panels/analysis/reportSettings";
import { getPGN, parsePGN } from "./chess";
import { unwrap } from "./unwrap";

export interface BatchAnalysisSettings {
    enginePath: string;
    engineSettings: EngineOption[];
    goMode: ReportSettings["goMode"];
    showVariations: boolean;
    annotateNovelties: boolean;
    referenceDb: string | null;
    reversed: boolean;
    createBackup: boolean;
}

export interface BatchGameInfo {
    index: number;
    white: string;
    black: string;
}

export interface BatchAnalysisProgress {
    total: number;
    completed: number;
    currentIndex: number | null;
    currentGame: BatchGameInfo | null;
}

export interface BatchGameFailure {
    index: number;
    name: string | null;
    error: string;
}

export interface BatchAnalysisResult {
    status: "completed" | "cancelled" | "failed";
    completed: number;
    failures: BatchGameFailure[];
    backupPath: string | null;
}

export interface BatchAnalysisHandlers {
    isCancelled?: () => boolean;
    onProgress?: (progress: BatchAnalysisProgress) => void;
    onReportKey?: (key: string | null) => void;
    onAnalysisId?: (id: string) => void;
}

function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function gameName(headers: { white?: string; black?: string } | undefined): string | null {
    if (!headers) return null;
    const white = headers.white?.trim();
    const black = headers.black?.trim();
    if (!white && !black) return null;
    return `${white || "?"} - ${black || "?"}`;
}

export async function analyzePgnFileInBatch(
    file: FileMetadata,
    settings: BatchAnalysisSettings,
    handlers: BatchAnalysisHandlers = {},
): Promise<BatchAnalysisResult> {
    const total = Math.max(0, file.numGames);
    const failures: BatchGameFailure[] = [];
    let completed = 0;
    let cancelled = false;
    let backupPath: string | null = null;

    if (settings.createBackup) {
        try {
            const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
            backupPath = `${file.path}.backup-${timestamp}.bak`;
            await copyFile(file.path, backupPath);
        } catch (error) {
            return {
                status: "failed",
                completed: 0,
                failures: [{ index: -1, name: null, error: errorMessage(error) }],
                backupPath: null,
            };
        }
    }

    for (let index = 0; index < total; index++) {
        if (handlers.isCancelled?.()) {
            cancelled = true;
            break;
        }

        let currentGame: BatchGameInfo | null = null;
        let reportKey: string | null = null;

        try {
            const games = unwrap(await commands.readGames(file.path, index, index));
            const pgn = games[0];
            if (!pgn?.trim()) {
                throw new Error(`Game ${index + 1} is empty`);
            }

            const tree = await parsePGN(pgn);
            currentGame = {
                index,
                white: tree.headers.white,
                black: tree.headers.black,
            };

            handlers.onProgress?.({
                total,
                completed,
                currentIndex: index,
                currentGame,
            });

            const store = createTreeStore(undefined, tree);
            reportKey = `batch_${file.path}_${index}_${crypto.randomUUID()}`;
            handlers.onReportKey?.(reportKey);

            const outcome: ReportOutcome = await runReport(reportKey, store, {
                engine: settings.enginePath,
                goMode: settings.goMode,
                settings: {
                    annotateNovelties: settings.annotateNovelties,
                    referenceDb: settings.referenceDb,
                    reversed: settings.reversed,
                },
                engineSettings: settings.engineSettings,
                showVariations: settings.showVariations,
                onAnalysisId: handlers.onAnalysisId,
            });

            if (handlers.isCancelled?.() || outcome === "cancelled") {
                cancelled = true;
                break;
            }
            if (outcome === "failed") {
                throw new Error("The engine analysis failed");
            }

            if (handlers.isCancelled?.()) {
                cancelled = true;
                break;
            }

            const state = store.getState();
            const analyzedPgn = getPGN(state.root, {
                headers: state.headers,
                comments: true,
                extraMarkups: true,
                glyphs: true,
                variations: true,
            });

            try {
                unwrap(await commands.writeGame(file.path, index, `${analyzedPgn}\n\n`));
            } catch (writeError) {
                failures.push({
                    index,
                    name: gameName({ white: currentGame.white, black: currentGame.black }),
                    error: errorMessage(writeError),
                });
                return { status: "failed", completed, failures, backupPath };
            }

            completed += 1;

            handlers.onProgress?.({
                total,
                completed,
                currentIndex: index,
                currentGame,
            });
        } catch (error) {
            if (handlers.isCancelled?.()) {
                cancelled = true;
                break;
            }

            failures.push({
                index,
                name: gameName(
                    currentGame
                        ? { white: currentGame.white, black: currentGame.black }
                        : undefined,
                ),
                error: errorMessage(error),
            });
        } finally {
            if (reportKey) handlers.onReportKey?.(null);
        }
    }

    if (!cancelled) {
        cancelled = handlers.isCancelled?.() ?? false;
    }
    return {
        status: cancelled ? "cancelled" : failures.length > 0 ? "failed" : "completed",
        completed,
        failures,
        backupPath,
    };
}
