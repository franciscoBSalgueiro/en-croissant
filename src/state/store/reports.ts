import { Channel } from "@tauri-apps/api/core";
import {
    commands,
    type AnalysisOptions,
    type EngineOption,
    type GoMode,
    type MoveAnalysis,
} from "@/bindings";
import { getMainLine } from "@/utils/chess";
import type { TreeNode } from "@/utils/treeReducer";
import type { TreeStore } from "./tree";

const reports = new Map<string, { store: TreeStore; cancel: () => void }>();

export function reportStore(tab: string) {
    return reports.get(tab)?.store;
}

export function cancelReport(tab: string) {
    reports.get(tab)?.cancel();
}

function matchesMainline(root: TreeNode, fens: string[]) {
    let node: TreeNode | undefined = root;
    for (const fen of fens) {
        if (node?.fen !== fen) return false;
        node = node.children[0];
    }
    return !node;
}

export interface ReportRequest {
    engine: string;
    goMode: GoMode;
    settings: Omit<AnalysisOptions, "fen" | "moves">;
    engineSettings: EngineOption[];
    showVariations: boolean;
    onAnalysisId?: (id: string) => void;
}

export type ReportOutcome = "completed" | "cancelled" | "failed";

export async function runReport(
    tab: string,
    store: TreeStore,
    request: ReportRequest,
): Promise<ReportOutcome> {
    if (reports.has(tab)) return "failed";
    const { root, addAnalysis, setReportInProgress } = store.getState();
    const id = `report_${tab}_${crypto.randomUUID()}`;
    request.onAnalysisId?.(id);
    let cancelled = false;
    const mainlineFens: string[] = [];
    for (let node = root; node; node = node.children[0]) mainlineFens.push(node.fen);
    const options = { reportId: id, showVariations: request.showVariations, mainlineFens };
    const streamed: MoveAnalysis[] = [];
    const channel = new Channel<[number, MoveAnalysis]>();
    channel.onmessage = ([updatedIndex, result]) => {
        if (store.getState().report.id !== id) return;
        streamed[updatedIndex] = result;
        addAnalysis(streamed, { ...options, updatedIndex });
    };

    function finish() {
        if (reports.get(tab) !== run) return;
        unsubscribe();
        reports.delete(tab);
        if (store.getState().report.id === id) setReportInProgress(false);
    }
    function cancel() {
        cancelled = true;
        finish();
        void commands.cancelAnalysis(id);
    }
    const unsubscribe = store.subscribe((next, prev) => {
        if (
            next.report.id !== id ||
            (next.root !== prev.root && !matchesMainline(next.root, mainlineFens))
        ) {
            cancel();
        }
    });
    const run = { store, cancel };
    reports.set(tab, run);

    let outcome: ReportOutcome = "completed";
    try {
        setReportInProgress(true, id);
        const analysis = await commands.analyzeGame(
            id,
            request.engine,
            request.goMode,
            { ...request.settings, fen: root.fen, moves: getMainLine(root) },
            request.engineSettings,
            channel,
        );
        if (cancelled) {
            outcome = "cancelled";
        } else if (analysis.status === "error") {
            outcome = "failed";
        } else if (store.getState().report.id === id) {
            addAnalysis(analysis.data, { ...options, streamed });
        }
    } catch {
        outcome = cancelled ? "cancelled" : "failed";
    } finally {
        finish();
        void commands.clearProgress(id);
    }
    return outcome;
}
