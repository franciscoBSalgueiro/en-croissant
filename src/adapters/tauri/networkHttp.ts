import { fetch } from "@tauri-apps/plugin-http";
import { error } from "@tauri-apps/plugin-log";
import type { NetworkHttpPort } from "@/application/network-imports/ports";

export const tauriNetworkHttp: NetworkHttpPort = {
    get(url, headers) {
        return fetch(url, { method: "GET", headers });
    },
};

export const tauriNetworkLog = {
    error(message: string): void {
        void error(message);
    },
};
