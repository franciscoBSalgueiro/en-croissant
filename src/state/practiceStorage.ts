// Match the database and serialized Jotai keys used by earlier local builds.
const decks = new Map<string, string>();
const overflow = new Map<string, string>();
let database: IDBDatabase;
let failed = false;

export function reportStorageError(error: unknown) {
    console.error("Practice storage", error);
    failed = true;
    if (document.getElementById("practice-error")) return;
    const banner = document.createElement("div");
    banner.id = "practice-error";
    banner.role = "alert";
    banner.style.cssText =
        "position:fixed;inset:0 0 auto;z-index:999999;background:#8c2424;color:white;padding:14px";
    banner.textContent =
        "Practice storage failed. Stop reviewing and restart En Croissant. " + String(error);
    document.body.append(banner);
}

function transaction(mode: IDBTransactionMode, run: (store: IDBObjectStore) => void) {
    return new Promise<void>((resolve, reject) => {
        const tx = database.transaction("decks", mode);
        tx.onabort = () => reject(tx.error ?? new Error("Practice transaction aborted"));
        tx.oncomplete = () => resolve();
        try {
            run(tx.objectStore("decks"));
        } catch (error) {
            tx.abort();
            reject(error);
        }
    });
}

// Hydrate before rendering. Never replace an existing review with a stale localStorage copy.
export async function initPracticeStorage(validate: (data: unknown) => unknown) {
    database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("EnCroissantPractice", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("decks");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error("Close other En Croissant windows first."));
    });
    database.onversionchange = () => {
        database.close();
        reportStorageError("Database version changed.");
    };
    await transaction("readonly", (store) => {
        const cursor = store.openCursor();
        cursor.onsuccess = () => {
            const entry = cursor.result;
            if (!entry) return;
            decks.set(String(entry.key), entry.value);
            entry.continue();
        };
    });
    const missing = new Map<string, string>();
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith("deck-") || decks.has(key)) continue;
        const value = localStorage.getItem(key);
        if (value !== null) missing.set(key, value);
    }
    for (const value of [...decks.values(), ...missing.values()]) validate(JSON.parse(value));
    if (missing.size) {
        await transaction("readwrite", (store) => {
            for (const [key, value] of missing) store.add(value, key);
        });
        for (const [key, value] of missing) decks.set(key, value);
    }
}

export const practiceStorage = {
    getItem: (key: string) => decks.get(key) ?? null,
    setItem(key: string, value: string) {
        if (failed || decks.get(key) === value) return;
        decks.set(key, value);
        transaction("readwrite", (store) => store.put(value, key)).catch(reportStorageError);
    },
    removeItem(key: string) {
        if (failed) return;
        decks.delete(key);
        localStorage.removeItem(key);
        transaction("readwrite", (store) => store.delete(key)).catch(reportStorageError);
    },
};

export async function clearPracticeStorage() {
    await transaction("readwrite", (store) => store.clear());
    decks.clear();
    overflow.clear();
}

// Keep oversized open games in memory for the current session only.
export const gameStorage = {
    getItem: (key: string) => overflow.get(key) ?? sessionStorage.getItem(key),
    setItem(key: string, value: string) {
        try {
            sessionStorage.setItem(key, value);
            overflow.delete(key);
        } catch (error) {
            if (!(error instanceof DOMException && error.name === "QuotaExceededError"))
                throw error;
            overflow.set(key, value);
            sessionStorage.removeItem(key);
        }
    },
    removeItem(key: string) {
        overflow.delete(key);
        sessionStorage.removeItem(key);
    },
};
