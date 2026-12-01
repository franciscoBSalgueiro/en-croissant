import { fetch } from "@tauri-apps/plugin-http";
import type { Platform } from "@tauri-apps/plugin-os";
import useSWR from "swr";
import { isBmi2Compatible } from "@/adapters/tauri/engineCompatibility";
import type { LocalEngine } from "@/utils/engines";

export function useDefaultEngines(os: Platform | undefined, opened: boolean) {
    const { data, error, isLoading } = useSWR(opened ? os : null, async (platform: Platform) => {
        const bmi2 = await isBmi2Compatible();
        const response = await fetch(
            `https://www.encroissant.org/engines?os=${platform}&bmi2=${bmi2}`,
            { method: "GET" },
        );
        if (!response.ok) throw new Error("Failed to fetch engines");
        return (await response.json()).filter(
            (engine: { os: Platform; bmi2: boolean }) =>
                engine.os === platform && engine.bmi2 === bmi2,
        );
    });
    return { defaultEngines: data as LocalEngine[], error, isLoading };
}
