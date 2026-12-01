import type { Tab } from "./types";

export function placeTab(previous: Tab[], next: Tab): Tab[] {
    if (previous.length === 1 && previous[0].type === "new" && next.type !== "new") {
        return [next];
    }
    return [...previous, next];
}
