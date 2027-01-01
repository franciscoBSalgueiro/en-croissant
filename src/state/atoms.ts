import { hasNeoSound } from "@/utils/localTheme";
import { practiceStorage } from "./practiceStorage";
import type { MantineColor } from "@mantine/core";
import { resolve } from "@tauri-apps/api/path";
import { exists, mkdir, readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { parseUci } from "chessops";
import { INITIAL_FEN, makeFen } from "chessops/fen";
import equal from "fast-deep-equal";
import { atom, type PrimitiveAtom } from "jotai";
import {
    atomFamily,
    atomWithDefault,
    atomWithStorage,
    createJSONStorage,
    unwrap,
} from "jotai/utils";
import type { AtomFamily } from "jotai/vanilla/utils/atomFamily";
import type {
    AsyncStorage,
    AsyncStringStorage,
    SyncStorage,
} from "jotai/vanilla/utils/atomWithStorage";
import type { ReviewLog } from "ts-fsrs";
import { z } from "zod";
import { commands, type BestMoves, type GoMode, type ScoreValue } from "@/bindings";
import type { ArrowEvaluationSize } from "@/components/boards/arrowEvaluationLabel";
import { DEFAULT_TIME_CONTROL, type OpponentSettings } from "@/components/boards/OpponentForm";
import { type Position, positionSchema } from "@/components/files/opening";
import type { LocalOptions } from "@/components/panels/database/DatabasePanel";
import { positionFromFen, swapMove } from "@/utils/chessops";
import type { SuccessDatabaseInfo } from "@/utils/db";
import { type Engine, type EngineSettings, engineSchema } from "@/utils/engines";
import {
    type LichessGamesOptions,
    lichessGamesOptionsSchema,
    type MasterGamesOptions,
    masterOptionsSchema,
} from "@/utils/lichess/explorer";
import { getWinChance, normalizeScore } from "@/utils/score";
import { genID, type Tab, tabSchema } from "@/utils/tabs";
import { getEnginesDir } from "../utils/directories";
import type { Session } from "../utils/session";
import { createAsyncZodStorage, createZodStorage } from "./utils";

const zodArray = <Input, Output>(itemSchema: z.ZodType<Output, z.ZodTypeDef, Input>) => {
    const catchValue = {} as never;

    const res = z
        .array(itemSchema.catch(catchValue))
        .transform((a) => a.filter((o): o is Output => o !== catchValue))
        .catch([]);

    return res as z.ZodType<Output[], z.ZodTypeDef, Input[]>;
};

// Tabs

const firstTab: Tab = {
    name: "Tab.NewTab",
    value: genID(),
    type: "new",
    gameOrigin: {
        kind: "none",
    },
};

export const tabsAtom = atomWithStorage<Tab[]>(
    "tabs",
    [firstTab],
    createZodStorage(z.array(tabSchema), sessionStorage),
);

export const activeTabAtom = atomWithStorage<string | null>(
    "activeTab",
    firstTab.value,
    createJSONStorage(() => sessionStorage),
);

export const expandedDirectoriesAtom = atomWithStorage<string[]>(
    "expanded-directories",
    [],
    createZodStorage(z.array(z.string()), sessionStorage),
);

export const currentTabAtom = atom(
    (get) => {
        const tabs = get(tabsAtom);
        const activeTab = get(activeTabAtom);
        return tabs.find((tab) => tab.value === activeTab) ?? tabs[0];
    },
    (get, set, newValue: Tab | ((currentTab: Tab) => Tab)) => {
        const tabs = get(tabsAtom);
        const current = get(currentTabAtom);
        if (!current) return;
        const nextValue = typeof newValue === "function" ? newValue(current) : newValue;
        const newTabs = tabs.map((tab) => {
            if (tab.value === current.value) {
                return nextValue;
            }
            return tab;
        });
        set(tabsAtom, newTabs);
    },
);

// Directories
export const storedDocumentDirAtom = atomWithStorage<string>("document-dir", "", undefined, {
    getOnInit: true,
});
export const storedDatabasesDirAtom = atomWithStorage<string>("databases-dir", "", undefined, {
    getOnInit: true,
});
export const storedEnginesDirAtom = atomWithStorage<string>("engines-dir", "", undefined, {
    getOnInit: true,
});
export const storedPuzzlesDirAtom = atomWithStorage<string>("puzzles-dir", "", undefined, {
    getOnInit: true,
});

async function ensureParentDir(path: string): Promise<void> {
    const separator = path.includes("\\") ? "\\" : "/";
    const lastSeparator = path.lastIndexOf(separator);
    if (lastSeparator === -1) return;

    const parentDir = path.slice(0, lastSeparator);
    if (!parentDir) return;

    if (!(await exists(parentDir))) {
        await mkdir(parentDir, { recursive: true });
    }
}

async function getEnginesStoragePath(key: string): Promise<string> {
    const enginesDir = await getEnginesDir();
    const filename = key.replace(/^engines[\\/]/, "");
    return resolve(enginesDir, filename);
}

const enginesFileStorage: AsyncStringStorage = {
    async getItem(key) {
        try {
            return await readTextFile(await getEnginesStoragePath(key));
        } catch {
            return null;
        }
    },
    async setItem(key, newValue) {
        const path = await getEnginesStoragePath(key);
        await ensureParentDir(path);
        await writeTextFile(path, newValue);
    },
    async removeItem(key) {
        const path = await getEnginesStoragePath(key);
        try {
            await writeTextFile(path, "[]");
        } catch {
            // no-op
        }
    },
};

const enginesSchema = zodArray(engineSchema).transform((engines) => {
    const ids = new Set<string>();

    return engines.map((engine) => {
        if (ids.has(engine.id)) {
            return { ...engine, id: crypto.randomUUID() };
        }
        ids.add(engine.id);
        return engine;
    });
});

export const enginesAtom = unwrap(
    atomWithStorage<Engine[]>(
        "engines/engines.json",
        [],
        createAsyncZodStorage(enginesSchema, enginesFileStorage) as AsyncStorage<Engine[]>,
    ),
    (prev) => prev,
);

// Settings

export const tableViewAtom = atomWithStorage<boolean>("table-view", false);

export const fontSizeAtom = atomWithStorage(
    "font-size",
    Number.parseInt(document.documentElement.style.fontSize) || 100,
);

export const moveNotationTypeAtom = atomWithStorage<"letters" | "symbols" | "lan">(
    "letters",
    "symbols",
);
export const moveMethodAtom = atomWithStorage<"drag" | "select" | "both">("move-method", "both");
export const pieceAnimationAtom = atomWithStorage<"none" | "fast" | "normal" | "slow">(
    "piece-animation",
    "normal",
);
export const spellCheckAtom = atomWithStorage<boolean>("spell-check", false);
export const moveInputAtom = atomWithStorage<boolean>("move-input", false);
export const showDestsAtom = atomWithStorage<boolean>("show-dests", true);
export const moveHighlightAtom = atomWithStorage<boolean>("move-highlight", true);
export const snapArrowsAtom = atomWithStorage<boolean>("snap-dests", true);
export const showArrowsAtom = atomWithStorage<boolean>("show-arrows", true);
export const showArrowEvaluationsAtom = atomWithStorage<boolean>("show-arrow-evaluations", false);
export const arrowEvaluationSizeAtom = atomWithStorage<ArrowEvaluationSize>(
    "arrow-evaluation-size",
    "small",
);
export const showMoveExplanationsAtom = atomWithStorage<boolean>("show-move-explanations", true);
export const showVisualExplanationsAtom = atomWithStorage<boolean>(
    "show-visual-explanations",
    true,
);
export const showThreatAlertsAtom = atomWithStorage<boolean>("show-threat-alerts", true);
export type MistakeTrainingPhase = "idle" | "guess" | "revealed";
export const mistakeTrainingPhaseAtom = atom<MistakeTrainingPhase>("idle");
export const showConsecutiveArrowsAtom = atomWithStorage<boolean>("show-consecutive-arrows", false);
export const showVariationArrowsAtom = atomWithStorage<boolean>("show-variation-arrows", false);
export const eraseDrawablesOnClickAtom = atomWithStorage<boolean>(
    "erase-drawables-on-click",
    false,
);
export const autoPromoteAtom = atomWithStorage<boolean>("auto-promote", true);
export const autoSaveAtom = atomWithStorage<boolean>("auto-save", true);
export const previewBoardOnHoverAtom = atomWithStorage<boolean>("preview-board-on-hover", true);
export const flipBoardAfterMoveAtom = atomWithStorage<boolean>("flip-board-after-move", true);
export const enableBoardScrollAtom = atomWithStorage<boolean>("board-scroll", true);
export const materialDisplayAtom = atomWithStorage<"diff" | "all" | "none">(
    "material-display",
    "all",
);
export const defaultPanelTabAtom = atomWithStorage<"analysis" | "database" | "annotate" | "info">(
    "default-panel-tab",
    "info",
    undefined,
    { getOnInit: true },
);
export const forcedEnPassantAtom = atomWithStorage<boolean>("forced-ep", false);
export const showCoordinatesAtom = atomWithStorage<"no" | "edge" | "all">(
    "show-coordinates-v2",
    "no",
    undefined,
    { getOnInit: true },
);
export const soundCollectionAtom = atomWithStorage<string>(
    "sound-collection",
    hasNeoSound ? "neo" : "standard",
    undefined,
    {
        getOnInit: true,
    },
);

export const clockWarningsAtom = atomWithStorage("clock-warnings", true);
export const victoryEffectsAtom = atomWithStorage("victory-effects", true);
export const soundVolumeAtom = atomWithStorage<number>("sound-volume", 0.8, undefined, {
    getOnInit: true,
});

export const pieceSetAtom = atomWithStorage<string>("piece-set", "staunty");
export const boardImageAtom = atomWithStorage<string>("board-image", "gray.svg");
export const is3dAtom = atomWithStorage<boolean>("is-3d", false);
export const primaryColorAtom = atomWithStorage<MantineColor>("mantine-primary-color", "blue");
export const sessionsAtom = atomWithStorage<Session[]>("sessions", []);
export const nativeBarAtom = atomWithStorage<boolean>("native-bar", false);
export const isCompactLayoutAtom = atom<boolean>(false);
export const showSidebarAtom = atomWithStorage<boolean>("show-sidebar", true);
export const showTabBarAtom = atomWithStorage<boolean>("show-tabbar", true);
export const telemetryEnabledAtom = atomWithStorage<boolean>("telemetry-enabled", true, undefined, {
    getOnInit: true,
});

// Recent Files

export type RecentFile = {
    name: string;
    path: string;
    type: "game" | "repertoire" | "tournament" | "puzzle" | "other";
    lastOpened: number;
};

const MAX_RECENT_FILES = 10;

export const recentFilesAtom = atomWithStorage<RecentFile[]>("recent-files", []);

export const addRecentFileAtom = atom(null, (get, set, file: Omit<RecentFile, "lastOpened">) => {
    const current = get(recentFilesAtom);
    const filtered = current.filter((f) => f.path !== file.path);
    const updated = [{ ...file, lastOpened: Date.now() }, ...filtered].slice(0, MAX_RECENT_FILES);
    set(recentFilesAtom, updated);
});

// Database

export const storedReferenceDbAtom = atomWithStorage<string | null>("reference-database", null);

export const referenceDbAtom = unwrap(
    atom(async (get) => {
        const path = get(storedReferenceDbAtom);
        if (!path) return null;

        try {
            const result = await commands.getDbInfo(path);
            return result.status === "ok" && !result.data.needs_conversion ? path : null;
        } catch {
            return null;
        }
    }),
    () => null,
);

export const selectedPuzzleDbAtom = atomWithStorage<string | null>("puzzle-db", null);

export type DatabaseConversionState = {
    inProgress: boolean;
    totalGames: number;
    elapsedSeconds: number;
    targetDatabasePath: string | null;
    targetDatabaseTitle: string | null;
    sourceFileName: string | null;
};

export const databaseConversionStateAtom = atomWithStorage<DatabaseConversionState>(
    "database-conversion-state",
    {
        inProgress: false,
        totalGames: 0,
        elapsedSeconds: 0,
        targetDatabasePath: null,
        targetDatabaseTitle: null,
        sourceFileName: null,
    },
    createJSONStorage(() => sessionStorage),
);

export const selectedDatabaseAtom = atomWithStorage<SuccessDatabaseInfo | null>(
    "database-view",
    null,
    createJSONStorage(() => sessionStorage),
);

// Game Settings

export type GameInputColor = "white" | "random" | "black";

export const gameInputColorAtom = atomWithStorage<GameInputColor>("game-input-color", "white");

const defaultPlayerSettings: OpponentSettings = {
    type: "human",
    name: "Player",
    timeControl: DEFAULT_TIME_CONTROL,
    timeUnit: "m",
    incrementUnit: "s",
};
export const gamePlayer1SettingsAtom = atomWithStorage<OpponentSettings>(
    "game-player1-settings",
    defaultPlayerSettings,
);

export const gamePlayer2SettingsAtom = atomWithStorage<OpponentSettings>(
    "game-player2-settings",
    defaultPlayerSettings,
);

export const gameSameTimeControlAtom = atomWithStorage<boolean>("game-same-time-control", true);

export const gameOpeningBookPathAtom = atomWithStorage<string | null>(
    "game-opening-book-path",
    null,
);

export const gameOpeningBookEnabledAtom = atomWithStorage<boolean>(
    "game-opening-book-enabled",
    false,
);

export const gameOpeningBookMaxPlyAtom = atomWithStorage<number>("game-opening-book-max-ply", 40);

function tabValue<T extends object | string | boolean | number | null | undefined>(
    family: AtomFamily<string, PrimitiveAtom<T>>,
) {
    return atom(
        (get) => {
            const tab = get(currentTabAtom);
            if (!tab) throw new Error("No tab selected");
            const atom = family(tab.value);
            return get(atom);
        },
        (get, set, newValue: T | ((currentValue: T) => T)) => {
            const tab = get(currentTabAtom);
            if (!tab) throw new Error("No tab selected");
            const nextValue =
                typeof newValue === "function" ? newValue(get(tabValue(family))) : newValue;
            const atom = family(tab.value);
            set(atom, nextValue);
        },
    );
}

// Puzzles
export const hidePuzzleRatingAtom = atomWithStorage<boolean>("hide-puzzle-rating", false);
export const progressivePuzzlesAtom = atomWithStorage<boolean>("progressive-puzzles", false);
export const jumpToNextPuzzleAtom = atomWithStorage<boolean>("puzzle-jump-immediately", true);
export const trackPuzzleTimeAtom = atomWithStorage<boolean>("track-puzzle-time", true);
export const puzzleRatingRangeAtom = atomWithStorage<[number, number]>(
    "puzzle-ratings",
    [1000, 1500],
);

export const puzzleThemeAtom = atomWithStorage<string | null>("puzzle-theme", null);

export const coverageMinGamesAtom = atomWithStorage<number>("coverage-min-games", 50);

export const puzzleTimerFamily = atomFamily((_tab: string) => atom<number | null>(null));
export const currentPuzzleTimerAtom = tabValue(puzzleTimerFamily);

// CP / WDL

export const reportTypeAtom = atom<"CP" | "WDL">("CP");

export const scoreTypeFamily = atomFamily((_engine: string) => atom<"cp" | "wdl">("cp"));

// Per tab settings

export const boardEditingFamily = atomFamily((_tab: string) => atom(false));
export const currentBoardEditingAtom = tabValue(boardEditingFamily);

const threatFamily = atomFamily((_tab: string) => atom(false));
export const currentThreatAtom = tabValue(threatFamily);

const evalOpenFamily = atomFamily((_tab: string) => atom(true));
export const currentEvalOpenAtom = tabValue(evalOpenFamily);

const evalBarDisplayFamily = atomFamily((_tab: string) => atom<"cp" | "wdl">("cp"));
export const currentEvalBarDisplayAtom = tabValue(evalBarDisplayFamily);

const invisibleFamily = atomFamily((_tab: string) => atom(false));
export const currentInvisibleAtom = tabValue(invisibleFamily);

const showCommentsFamily = atomFamily((_tab: string) => atom(true));
export const currentShowCommentsAtom = tabValue(showCommentsFamily);

const showVariationsFamily = atomFamily((_tab: string) => atom(true));
export const currentShowVariationsAtom = tabValue(showVariationsFamily);

// A board shows the tab chosen in Settings until another one is picked (repertoires open
// on "practice")
export const tabFamily = atomFamily((_tab: string) =>
    atomWithDefault<string>((get) => get(defaultPanelTabAtom)),
);
export const currentTabSelectedAtom = tabValue(tabFamily);

const reportModalOpenFamily = atomFamily((_tab: string) => atom(false));
export const currentReportModalOpenAtom = tabValue(reportModalOpenFamily);

const localOptionsFamily = atomFamily((_tab: string) => atom<Omit<LocalOptions, "path">>({}));
export const currentLocalOptionsAtom = tabValue(localOptionsFamily);

export const lichessOptionsAtom = atomWithStorage<LichessGamesOptions>(
    "lichess-all-options",
    {
        ratings: [1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500],
        speeds: ["bullet", "blitz", "rapid", "classical", "correspondence"],
        color: "white",
    },
    createZodStorage(lichessGamesOptionsSchema, localStorage),
    {
        getOnInit: true,
    },
);

export const masterOptionsAtom = atomWithStorage<MasterGamesOptions>(
    "lichess-master-options",
    {},
    createZodStorage(masterOptionsSchema, localStorage),
    {
        getOnInit: true,
    },
);

const dbTypeFamily = atomFamily((_tab: string) =>
    atom<"local" | "lch_all" | "lch_master">("local"),
);
export const currentDbTypeAtom = tabValue(dbTypeFamily);

const dbTabFamily = atomFamily((_tab: string) => atom("stats"));
export const currentDbTabAtom = tabValue(dbTabFamily);

const analysisTabFamily = atomFamily((_tab: string) => atom("engines"));
export const currentAnalysisTabAtom = tabValue(analysisTabFamily);

const practiceTabFamily = atomFamily((_tab: string) => atom("train"));
export const currentPracticeTabAtom = tabValue(practiceTabFamily);

const expandedEnginesFamily = atomFamily((_tab: string) => atom<string[] | undefined>(undefined));
export const currentExpandedEnginesAtom = tabValue(expandedEnginesFamily);

export const currentDetachedEngineAtom = atomWithStorage<string | null>("detached-engine", null);

const pgnOptionsFamily = atomFamily((_tab: string) =>
    atom({
        comments: true,
        glyphs: true,
        variations: true,
        extraMarkups: true,
    }),
);
export const currentPgnOptionsAtom = tabValue(pgnOptionsFamily);

const currentPuzzleFamily = atomFamily((_tab: string) => atom(0));
export const currentPuzzleAtom = tabValue(currentPuzzleFamily);

// Game

type GameState = "settingUp" | "playing" | "gameOver";
const gameStateFamily = atomFamily((_tab: string) => atom<GameState>("settingUp"));
export const currentGameStateAtom = tabValue(gameStateFamily);

const playersFamily = atomFamily((_tab: string) =>
    atom<{
        white: OpponentSettings;
        black: OpponentSettings;
    }>({ white: {} as OpponentSettings, black: {} as OpponentSettings }),
);
export const currentPlayersAtom = tabValue(playersFamily);

const gameIdFamily = atomFamily((_tab: string) => atom<string | null>(null));
export const currentGameIdAtom = tabValue(gameIdFamily);

// Practice

const reviewLogSchema = z
    .object({
        fen: z.string(),
    })
    .passthrough();

export const practiceDataSchema = z.object({
    positions: positionSchema.array(),
    logs: reviewLogSchema.array(),
});

export type PracticeData = {
    positions: Position[];
    logs: (ReviewLog & { fen: string })[];
};

export const deckAtomFamily = atomFamily(
    ({ file, game }: { file: string; game: number }) =>
        atomWithStorage<PracticeData>(
            `deck-${file}-${game}`,
            {
                positions: [],
                logs: [],
            },
            createZodStorage(
                practiceDataSchema,
                practiceStorage,
            ) as unknown as SyncStorage<PracticeData>,
            { getOnInit: true },
        ),

    (a, b) => a.file === b.file && a.game === b.game,
);

export type PracticePhase =
    | "idle" // Not practicing
    | "waiting" // Waiting for user to make a move
    | "correct" // Move was correct, waiting for quality rating
    | "incorrect"; // Move was incorrect, showing feedback

export type PracticeState = {
    phase: PracticePhase;
    currentFen?: string;
    answer?: string;
    playedMove?: string;
    timeTaken?: number;
    positionIndex?: number;
};

export const practiceStateFamily = atomFamily((_tab: string) =>
    atom<PracticeState>({ phase: "idle" }),
);
export const practiceStateAtom = tabValue(practiceStateFamily);

export type PracticeSessionStats = {
    mode: "anki" | "full";
    remainingPositions: number[];
    correct: number;
    incorrect: number;
    streak: number;
    bestStreak: number;
};

const practiceSessionStatsFamily = atomFamily((_tab: string) =>
    atom<PracticeSessionStats>({
        mode: "anki",
        remainingPositions: [],
        correct: 0,
        incorrect: 0,
        streak: 0,
        bestStreak: 0,
    }),
);
export const practiceSessionStatsAtom = tabValue(practiceSessionStatsFamily);

export const practiceAutoDifficultyAtom = atomWithStorage<"none" | "1" | "2" | "3" | "4">(
    "practice-auto-difficulty",
    "none",
);

const practiceCardStartTimeFamily = atomFamily((_tab: string) => atom<number>(0));
export const practiceCardStartTimeAtom = tabValue(practiceCardStartTimeFamily);

export const engineMovesFamily = atomFamily(
    ({ tab: _tab, engine: _engine }: { tab: string; engine: string }) =>
        atom<Map<string, BestMoves[]>>(new Map()),
    (a, b) => a.tab === b.tab && a.engine === b.engine,
);

export const engineProgressFamily = atomFamily(
    ({ tab: _tab, engine: _engine }: { tab: string; engine: string }) => atom<number>(0),
    (a, b) => a.tab === b.tab && a.engine === b.engine,
);

// returns the best moves of each engine for the current position
export const bestMovesFamily = atomFamily(
    ({ fen, gameMoves }: { fen: string; gameMoves: string[] }) =>
        atom<Map<number, { pv: string[]; winChance: number; score: ScoreValue }[]>>((get) => {
            const tab = get(activeTabAtom);
            if (!tab) return new Map();
            const engines = get(enginesAtom);
            if (!engines) return new Map();
            const bestMoves = new Map<
                number,
                { pv: string[]; winChance: number; score: ScoreValue }[]
            >();
            let n = 0;
            for (const engine of engines.filter((e) => e.loaded)) {
                const engineMoves = get(engineMovesFamily({ tab, engine: engine.id }));
                const [pos] = positionFromFen(fen);
                let finalFen = INITIAL_FEN;
                if (pos) {
                    for (const move of gameMoves) {
                        const m = parseUci(move);
                        pos.play(m!);
                    }
                    finalFen = makeFen(pos.toSetup());
                }
                const moves =
                    engineMoves.get(`${swapMove(finalFen)}:`) ||
                    engineMoves.get(`${fen}:${gameMoves.join(",")}`);
                if (moves && moves.length > 0) {
                    const bestWinChange = getWinChance(
                        normalizeScore(moves[0].score.value, pos?.turn || "white"),
                    );
                    bestMoves.set(
                        n,
                        moves.reduce<{ pv: string[]; winChance: number; score: ScoreValue }[]>(
                            (acc, m) => {
                                const winChance = getWinChance(
                                    normalizeScore(m.score.value, pos?.turn || "white"),
                                );
                                if (bestWinChange - winChance < 10) {
                                    acc.push({ pv: m.uciMoves, winChance, score: m.score.value });
                                }
                                return acc;
                            },
                            [],
                        ),
                    );
                }
                n++;
            }
            return bestMoves;
        }),
    (a, b) => a.fen === b.fen && equal(a.gameMoves, b.gameMoves),
);

// Raw engine lines for the actual position, including alternatives that fall
// outside the best-move arrow threshold. Used to validate threat suggestions.
export const engineLinesFamily = atomFamily(
    ({ fen, gameMoves }: { fen: string; gameMoves: string[] }) =>
        atom<Map<number, { pv: string[]; score: ScoreValue }[]>>((get) => {
            const tab = get(activeTabAtom);
            if (!tab) return new Map();
            const engines = get(enginesAtom);
            if (!engines) return new Map();
            const lines = new Map<number, { pv: string[]; score: ScoreValue }[]>();
            let n = 0;
            for (const engine of engines.filter((e) => e.loaded)) {
                const engineMoves = get(engineMovesFamily({ tab, engine: engine.id }));
                const moves = engineMoves.get(`${fen}:${gameMoves.join(",")}`);
                if (moves?.length) {
                    lines.set(
                        n,
                        moves.map((move) => ({ pv: move.uciMoves, score: move.score.value })),
                    );
                }
                n++;
            }
            return lines;
        }),
    (a, b) => a.fen === b.fen && equal(a.gameMoves, b.gameMoves),
);

export const firstEngineWithLinesFamily = atomFamily(
    ({ fen, gameMoves }: { fen: string; gameMoves: string[] }) =>
        atom<string | null>((get) => {
            const tab = get(activeTabAtom);
            if (!tab) return null;
            const engines = get(enginesAtom);
            if (!engines) return null;

            const [pos] = positionFromFen(fen);
            let finalFen = INITIAL_FEN;
            if (pos) {
                for (const move of gameMoves) {
                    const m = parseUci(move);
                    if (m) pos.play(m);
                }
                finalFen = makeFen(pos.toSetup());
            }

            for (const engine of engines.filter((e) => e.loaded)) {
                const engineMoves = get(engineMovesFamily({ tab, engine: engine.id }));
                const moves =
                    engineMoves.get(`${swapMove(finalFen)}:`) ||
                    engineMoves.get(`${fen}:${gameMoves.join(",")}`);

                if (moves && moves.length > 0) {
                    return engine.id;
                }
            }
            return null;
        }),
    (a, b) => a.fen === b.fen && equal(a.gameMoves, b.gameMoves),
);

export const tabEngineSettingsFamily = atomFamily(
    ({
        tab: _tab,
        engineId: _engineId,
        defaultSettings,
        defaultGo,
    }: {
        tab: string;
        engineId: string;
        defaultSettings?: EngineSettings;
        defaultGo?: GoMode;
    }) => {
        return atom<{
            enabled: boolean;
            settings: EngineSettings;
            go: GoMode;
            synced: boolean;
        }>({
            enabled: false,
            settings: defaultSettings || [],
            go: defaultGo || { t: "Infinite" },
            synced: true,
        });
    },
    (a, b) => a.tab === b.tab && a.engineId === b.engineId,
);

export const allEnabledAtom = atom((get) => {
    const engines = get(enginesAtom);
    if (!engines) return false;

    const v = engines
        .filter((e) => e.loaded)
        .every((engine) => {
            const atom = tabEngineSettingsFamily({
                tab: get(activeTabAtom)!,
                engineId: engine.id,
                defaultSettings: engine.type === "local" ? engine.settings || [] : undefined,
                defaultGo: engine.go ?? undefined,
            });
            return get(atom).enabled;
        });

    return v;
});

export const enableAllAtom = atom(null, (get, set, value: boolean) => {
    const engines = get(enginesAtom);
    if (!engines) return;

    for (const engine of engines.filter((e) => e.loaded)) {
        const atom = tabEngineSettingsFamily({
            tab: get(activeTabAtom)!,
            engineId: engine.id,
            defaultSettings: engine.type === "local" ? engine.settings || [] : undefined,
            defaultGo: engine.go ?? undefined,
        });
        set(atom, { ...get(atom), enabled: value });
    }
});
