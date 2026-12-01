import type { TreeState } from "@/domain/tree";

const DEBOUNCE_MS = 300;
type StoredTreeState = TreeState & { practicePath?: number[] | null };
type StoredTreeValue = { state: StoredTreeState; version?: number };
const pendingWrites = new Map<string, StoredTreeValue>();
let flushTimeout: ReturnType<typeof setTimeout> | null = null;

function flush() {
    for (const [name, value] of pendingWrites) {
        sessionStorage.setItem(name, JSON.stringify(value));
    }
    pendingWrites.clear();
}

function scheduleFlush() {
    if (flushTimeout) clearTimeout(flushTimeout);
    flushTimeout = setTimeout(() => {
        flushTimeout = null;
        flush();
    }, DEBOUNCE_MS);
}

function bindFlushHandlers() {
    if (typeof window === "undefined") return;
    const flushAndClearTimeout = () => {
        if (flushTimeout) {
            clearTimeout(flushTimeout);
            flushTimeout = null;
        }
        flush();
    };
    window.addEventListener("beforeunload", flushAndClearTimeout);
    window.addEventListener("pagehide", flushAndClearTimeout);
}

bindFlushHandlers();

export const treeSessionStorage = {
    getItem(name: string): StoredTreeValue | null {
        const pending = pendingWrites.get(name);
        if (pending) return pending;
        const stored = sessionStorage.getItem(name);
        return stored ? (JSON.parse(stored) as StoredTreeValue) : null;
    },
    setItem(name: string, value: StoredTreeValue): void {
        pendingWrites.set(name, value);
        scheduleFlush();
    },
    removeItem(name: string): void {
        pendingWrites.delete(name);
        sessionStorage.removeItem(name);
    },
};

export function seedTreeSession(tabId: string, tree: TreeState) {
    sessionStorage.setItem(tabId, JSON.stringify({ version: 0, state: tree }));
}
