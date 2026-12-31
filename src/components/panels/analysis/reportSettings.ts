import { atomWithStorage } from "jotai/utils";
import type { GoMode } from "@/bindings";

export type ReportSettings = {
    novelty: boolean;
    reversed: boolean;
    variations: boolean;
    goMode: Exclude<GoMode, { t: "Infinite" }>;
    engine: string;
};

export const reportSettingsAtom = atomWithStorage<ReportSettings>("report-settings", {
    novelty: true,
    reversed: true,
    variations: true,
    goMode: { t: "Time", c: 500 } as Exclude<GoMode, { t: "Infinite" }>,
    engine: "",
});
