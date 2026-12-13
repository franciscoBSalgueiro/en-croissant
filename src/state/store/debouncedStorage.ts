import { type PersistStorage, type StorageValue } from "zustand/middleware";

const DEBOUNCE_MS = 300;
const pendingWrites = new Map<string, StorageValue<unknown>>();

let flushTimeout: ReturnType<typeof setTimeout> | null = null;
let flushHandlersBound = false;

function flush() {
    if (pendingWrites.size === 0) {
        return;
    }

    const entries = Array.from(pendingWrites.entries());
    pendingWrites.clear();

    for (const [name, value] of entries) {
        try {
            sessionStorage.setItem(name, JSON.stringify(value));
        } catch (err) {
            console.warn(`Failed to persist "${name}" to sessionStorage:`, err);
        }
    }
}

function scheduleFlush(delay: number) {
    if (flushTimeout) {
        clearTimeout(flushTimeout);
    }

    flushTimeout = setTimeout(() => {
        flushTimeout = null;
        flush();
    }, delay);
}

function bindFlushHandlers() {
    if (flushHandlersBound || typeof window === "undefined") {
        return;
    }

    const flushAndClearTimeout = () => {
        if (flushTimeout) {
            clearTimeout(flushTimeout);
            flushTimeout = null;
        }

        flush();
    };

    window.addEventListener("beforeunload", flushAndClearTimeout);
    window.addEventListener("pagehide", flushAndClearTimeout);

    flushHandlersBound = true;
}

export function createDebouncedSessionStorage<S>(delay = DEBOUNCE_MS) {
    bindFlushHandlers();

    return {
        getItem: (name) => {
            const pending = pendingWrites.get(name);
            if (pending) {
                return pending as StorageValue<S>;
            }

            try {
                const stored = sessionStorage.getItem(name);
                return stored ? (JSON.parse(stored) as StorageValue<S>) : null;
            } catch (err) {
                console.warn(`Failed to read "${name}" from sessionStorage:`, err);
                return null;
            }
        },
        setItem: (name, value) => {
            pendingWrites.set(name, value as StorageValue<unknown>);
            scheduleFlush(delay);
        },
        removeItem: (name) => {
            pendingWrites.delete(name);
            try {
                sessionStorage.removeItem(name);
            } catch (err) {
                console.warn(`Failed to remove "${name}" from sessionStorage:`, err);
            }
        },
    } satisfies PersistStorage<S>;
}
