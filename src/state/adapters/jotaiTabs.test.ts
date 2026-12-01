import { createStore } from "jotai/vanilla";
import { describe, expect, it, vi } from "vitest";
import type { Tab } from "@/application/tabs/types";
import { activeTabAtom, tabFamily, tabsAtom } from "@/state/atoms";
import { createJotaiTabsAdapter } from "./jotaiTabs";

const existingTab: Tab = {
    name: "Existing",
    value: "existing",
    type: "analysis",
    gameOrigin: { kind: "none" },
};

const openedTab: Tab = {
    name: "Opened",
    value: "opened",
    type: "analysis",
    gameOrigin: { kind: "none" },
};

describe("createJotaiTabsAdapter compatibility setters", () => {
    it("delegates tab publication and activation to the supplied legacy setters", () => {
        const store = createStore();
        store.set(tabsAtom, [existingTab]);
        store.set(activeTabAtom, "existing");
        let legacyTabs = [existingTab];
        const setTabs = vi.fn((update: (previous: Tab[]) => Tab[]) => {
            legacyTabs = update(legacyTabs);
        });
        const setActiveTab = vi.fn();
        const adapter = createJotaiTabsAdapter(store, { setTabs, setActiveTab });

        adapter.publish(openedTab);
        adapter.activate(openedTab.value);

        expect(setTabs).toHaveBeenCalledOnce();
        expect(legacyTabs).toEqual([existingTab, openedTab]);
        expect(setActiveTab).toHaveBeenCalledExactlyOnceWith("opened");
        expect(store.get(tabsAtom)).toEqual([existingTab]);
        expect(store.get(activeTabAtom)).toBe("existing");
    });

    it("continues to write practice selection through the injected Jotai store", () => {
        const store = createStore();
        const adapter = createJotaiTabsAdapter(store, {
            setTabs: vi.fn(),
            setActiveTab: vi.fn(),
        });

        adapter.selectPractice("opened");

        expect(store.get(tabFamily("opened"))).toBe("practice");
    });
});
