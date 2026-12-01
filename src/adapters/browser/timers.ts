import type { LiveGameTimerPort } from "@/application/game/liveGame";

export const browserTimerPort: LiveGameTimerPort = {
    set(delayMs, callback) {
        return globalThis.setTimeout(callback, delayMs);
    },
    clear(handle) {
        globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>);
    },
};
