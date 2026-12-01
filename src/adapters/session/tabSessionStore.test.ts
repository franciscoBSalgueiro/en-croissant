import { createStore } from "jotai/vanilla";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { TreeState } from "@/domain/tree";
import persistedTree from "@/domain/tree/fixtures/tree-session-v0.json";
import { activeTabAtom, tabsAtom } from "@/state/atoms";
import { createTreeStore } from "@/state/store/tree";
import legacySession from "@/utils/tests/fixtures/legacy-file-open-session.json";
import { tabSessionStore } from "./tabSessionStore";
import { treeSessionStorage } from "./treeSessionStorage";

const originalId = "00000000";
const bytes = JSON.stringify(persistedTree);
const fixture = JSON.parse(bytes) as { version: number; state: TreeState };

beforeEach(() => {
    sessionStorage.clear();
    vi.useFakeTimers();
});

afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.restoreAllMocks();
    vi.useRealTimers();
    sessionStorage.clear();
});

test("reads the original tab, active tab, and tree through their current readers", () => {
    for (const [key, record] of Object.entries(legacySession)) {
        sessionStorage.setItem(key, record);
    }

    const store = createStore();
    const unsubscribeTabs = store.sub(tabsAtom, () => {});
    const unsubscribeActiveTab = store.sub(activeTabAtom, () => {});
    try {
        expect(store.get(tabsAtom)).toStrictEqual(JSON.parse(legacySession.tabs));
        expect(store.get(activeTabAtom)).toBe(originalId);
        const tree = JSON.parse(legacySession[originalId]).state;
        expect(tabSessionStore.load(originalId)).toStrictEqual(tree);
        expect(createTreeStore(originalId).getState().root).toStrictEqual(tree.root);
    } finally {
        unsubscribeTabs();
        unsubscribeActiveTab();
    }
});

test("seeds an immediate session that hydrates root, headers, and position", () => {
    const tree = { ...fixture.state, position: [0] };
    tabSessionStore.seed("seeded", tree);

    expect(sessionStorage.getItem("seeded")).not.toBeNull();
    const hydrated = createTreeStore("seeded").getState();
    expect(hydrated.root).toStrictEqual(tree.root);
    expect(hydrated.headers).toStrictEqual(tree.headers);
    expect(hydrated.position).toStrictEqual([0]);
    expect(hydrated.currentNode().san).toBe("e4");
});

test("round-trips the persisted shape, DTZ score, and outcome byte for byte", () => {
    sessionStorage.setItem("original", bytes);
    const value = tabSessionStore.load("original");
    expect(value).toStrictEqual(fixture.state);
    tabSessionStore.seed("copy", value!);
    expect(sessionStorage.getItem("copy")).toBe(bytes);
});

test("returns pending writes before stale storage and flushes the latest write", () => {
    tabSessionStore.seed("pending", fixture.state);
    const tree = createTreeStore("pending");
    const next = { ...fixture.state, position: [0] };
    tree.getState().setState(next);
    vi.advanceTimersByTime(299);
    expect(sessionStorage.getItem("pending")).toBe(bytes);
    expect(tabSessionStore.load("pending")).toMatchObject(next);

    const latest = { ...next, dirty: true };
    tree.getState().setState(latest);
    vi.advanceTimersByTime(1);
    expect(sessionStorage.getItem("pending")).toBe(bytes);
    vi.advanceTimersByTime(299);
    expect(JSON.parse(sessionStorage.getItem("pending")!).state).toMatchObject(latest);
    expect(tabSessionStore.load("pending")).toMatchObject(latest);

    sessionStorage.setItem("pending", bytes);
    expect(tabSessionStore.load("pending")).toStrictEqual(fixture.state);
});

test("removes a session and drops its pending write", () => {
    tabSessionStore.seed("removed", fixture.state);
    treeSessionStorage.setItem("removed", { version: 0, state: fixture.state });
    treeSessionStorage.removeItem("removed");
    vi.runOnlyPendingTimers();

    expect(sessionStorage.getItem("removed")).toBeNull();
    expect(tabSessionStore.load("removed")).toBeUndefined();
});

test.each(["beforeunload", "pagehide"])("flushes pending sessions on %s", (event) => {
    const schedule = vi.spyOn(globalThis, "setTimeout");
    const cancel = vi.spyOn(globalThis, "clearTimeout");
    treeSessionStorage.setItem(event, fixture);
    const timer = schedule.mock.results.at(-1)?.value;
    expect(timer).toBeDefined();
    expect(sessionStorage.getItem(event)).toBeNull();
    window.dispatchEvent(new Event(event));
    expect(sessionStorage.getItem(event)).toBe(bytes);
    expect(cancel).toHaveBeenCalledWith(timer);
});
