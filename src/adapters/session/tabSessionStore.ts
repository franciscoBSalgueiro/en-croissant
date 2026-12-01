import type { TreeState } from "@/domain/tree";
import type { TabSessionStore } from "@/application/tabs/ports";
import { treeSessionStorage, seedTreeSession } from "./treeSessionStorage";

export const tabSessionStore: TabSessionStore = {
    seed: seedTreeSession,
    load(tabId) {
        return treeSessionStorage.getItem(tabId)?.state;
    },
};
