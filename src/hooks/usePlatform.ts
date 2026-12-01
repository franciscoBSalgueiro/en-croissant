import { platform } from "@tauri-apps/plugin-os";
import useSWR from "swr";

export function usePlatform() {
    const result = useSWR("os", async () => platform());
    return { os: result.data, ...result };
}
