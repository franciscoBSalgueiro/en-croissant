import { fetch } from "@tauri-apps/plugin-http";
import useSWR from "swr";
import type { SuccessDatabaseInfo } from "@/application/databases/types";

export function useDefaultDatabases(opened: boolean) {
    const { data, error, isLoading } = useSWR(opened ? "default-dbs" : null, async () => {
        const response = await fetch("https://www.encroissant.org/databases", { method: "GET" });
        if (!response.ok) throw new Error("Failed to fetch engines");
        return (await response.json()) as SuccessDatabaseInfo[];
    });
    return { defaultDatabases: data, error, isLoading };
}
