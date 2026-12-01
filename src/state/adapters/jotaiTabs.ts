import type { createStore } from "jotai/vanilla";
import { addRecentFileAtom } from "@/adapters/session/recentFiles";
import { activeTabAtom, tabFamily, tabsAtom } from "@/state/atoms";
import type { TabPublicationPort } from "@/application/tabs/ports";
import { placeTab } from "@/application/tabs/placeTab";
import type { Tab } from "@/application/tabs/types";
import type { RecentFileInput, RecentFilesPort } from "@/application/recent-files/RecentFilesPort";

type Store = ReturnType<typeof createStore>;
type Setters = {
    setTabs(update: (previous: Tab[]) => Tab[]): void;
    setActiveTab(tabId: string): void;
};

export function createJotaiTabsAdapter(
    store: Store,
    setters?: Setters,
): TabPublicationPort & { recentFiles: RecentFilesPort } {
    return {
        recentFiles: {
            add(file: RecentFileInput) {
                store.set(addRecentFileAtom, file);
            },
        },
        publish(tab) {
            if (setters) setters.setTabs((previous) => placeTab(previous, tab));
            else store.set(tabsAtom, (previous) => placeTab(previous, tab));
        },
        activate(tabId) {
            if (setters) setters.setActiveTab(tabId);
            else store.set(activeTabAtom, tabId);
        },
        selectPractice(tabId) {
            store.set(tabFamily(tabId), "practice");
        },
    };
}
