import type { TreeState } from "@/domain/tree";
import type { Tab } from "./types";

export interface TabSessionStore {
    seed(tabId: string, tree: TreeState): void;
    load(tabId: string): TreeState | undefined;
}

export interface TabPublicationPort {
    publish(tab: Tab): void;
    activate(tabId: string): void;
    selectPractice(tabId: string): void;
}
