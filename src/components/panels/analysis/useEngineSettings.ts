import { useAtom, useAtomValue } from "jotai";
import { useCallback, useEffect } from "react";
import { activeTabAtom, enginesAtom, tabEngineSettingsFamily } from "@/state/atoms";
import type { Engine } from "@/utils/engines";
import type { Settings } from "./EngineSettingsForm";

/**
 * Engine settings for the active tab, kept in sync with the engine's own
 * defaults while the user has not diverged from them ("synced").
 */
export function useEngineSettings(engine: Engine) {
    const activeTab = useAtomValue(activeTabAtom);
    const [, setEngines] = useAtom(enginesAtom);
    const [settings, setRawSettings] = useAtom(
        tabEngineSettingsFamily({
            engineId: engine.id,
            defaultSettings: engine.settings ?? undefined,
            defaultGo: engine.go ?? undefined,
            tab: activeTab!,
        }),
    );

    useEffect(() => {
        if (!settings.synced) return;
        setRawSettings((prev) => ({
            ...prev,
            go: engine.go || prev.go,
            settings: engine.settings || prev.settings,
        }));
    }, [engine.settings, engine.go, settings.synced, setRawSettings]);

    const setSettings = useCallback(
        (fn: (prev: Settings) => Settings) => {
            const newSettings = fn(settings);
            setRawSettings(newSettings);
            if (!newSettings.synced) return;
            setEngines(async (prev) =>
                (await prev).map((o) =>
                    o.id === engine.id
                        ? { ...o, settings: newSettings.settings, go: newSettings.go }
                        : o,
                ),
            );
        },
        [engine, settings, setRawSettings, setEngines],
    );

    return { settings, setSettings };
}
