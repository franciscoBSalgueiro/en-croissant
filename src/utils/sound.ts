import { moveCue, type GameCue, type Side } from "./gameCues";
import { neoSound } from "./localTheme";
import { convertFileSrc } from "@tauri-apps/api/core";
import { resolveResource } from "@tauri-apps/api/path";
import { platform } from "@tauri-apps/plugin-os";
import { getDefaultStore } from "jotai";
import { commands } from "@/bindings/generated";
import { soundCollectionAtom, soundVolumeAtom } from "@/state/atoms";

const POOL_SIZE = 5;
const audioPool = Array.from({ length: POOL_SIZE }, () => new Audio());
let poolIndex = 0;

let soundServerPort: number | null = null;
const soundUrlCache = new Map<string, string[]>();

function isLinux(): boolean {
    try {
        return platform() === "linux";
    } catch {
        return false;
    }
}

let lastTime = 0;
type SoundType = "Move" | "Capture" | "Check" | "Castles" | "Checkmate";

export function getSoundType(
    capture: boolean,
    check: boolean,
    castles = false,
    checkmate = false,
): SoundType {
    if (checkmate) {
        return "Checkmate";
    }
    if (castles) {
        return "Castles";
    }
    if (check) {
        return "Check";
    }
    if (capture) {
        return "Capture";
    }
    return "Move";
}

export function getSoundTypes(type: SoundType, capture = false): SoundType[] {
    const fallback = capture ? "Capture" : "Move";
    switch (type) {
        case "Checkmate":
            return ["Checkmate", "Check", fallback];
        case "Check":
            return ["Check", fallback];
        case "Castles":
            return [type, "Move"];
        default:
            return [type];
    }
}

async function getSoundServerPort(): Promise<number> {
    if (soundServerPort !== null) {
        return soundServerPort;
    }
    const result = await commands.getSoundServerPort();
    if (result.status === "ok") {
        soundServerPort = result.data;
        return soundServerPort;
    }
    throw new Error("Failed to get sound server port");
}

export function playGameCue(event: GameCue) {
    playSound(false, false, false, false, { event });
}

export function playSound(
    capture: boolean,
    check: boolean,
    castles = false,
    checkmate = false,
    context: { san?: string; side?: Side; home?: Side; event?: GameCue } = {},
) {
    const store = getDefaultStore();
    const selected = store.get(soundCollectionAtom);
    const clip =
        selected === "neo"
            ? neoSound(context.event ?? moveCue(context.san ?? "", context.side, context.home))
            : undefined;
    if (context.event && !clip) return;
    // only play at most 1 sound every 75ms
    const now = Date.now();
    if (!context.event && now - lastTime < 75) {
        return;
    }
    lastTime = now;

    const collection = selected === "neo" ? "standard" : selected;
    const volume = store.get(soundVolumeAtom);

    const type = getSoundType(capture, check, castles, checkmate);
    const soundTypes = getSoundTypes(type, capture);

    const cacheKey = `${collection}/${soundTypes.join("/")}`;

    const playWithUrls = (urls: string[]) => {
        const [url, ...fallbackUrls] = urls;
        if (!url) {
            console.error(`No sound resources available for ${collection}/${type}`);
            return;
        }

        const player = audioPool[poolIndex];
        poolIndex = (poolIndex + 1) % POOL_SIZE;

        player.src = url;
        player.volume = volume;
        player.play().catch((error) => {
            if (fallbackUrls.length > 0) {
                playWithUrls(fallbackUrls);
            } else {
                console.error("Audio playback error:", error);
            }
        });
    };

    if (clip) {
        playWithUrls([clip]);
        return;
    }
    if (isLinux()) {
        getSoundServerPort()
            .then((port) => {
                const urls = soundTypes.map(
                    (soundType) => `http://127.0.0.1:${port}/${collection}/${soundType}.mp3`,
                );
                playWithUrls(urls);
            })
            .catch((error) => {
                console.error("Failed to load sound server:", error);
            });
    } else {
        if (soundUrlCache.has(cacheKey)) {
            playWithUrls(soundUrlCache.get(cacheKey)!);
            return;
        }

        const resolveSoundUrls = async () => {
            const urls: string[] = [];
            let lastError: unknown;

            for (const soundType of soundTypes) {
                try {
                    const filePath = await resolveResource(`sound/${collection}/${soundType}.mp3`);
                    urls.push(convertFileSrc(filePath));
                } catch (error) {
                    lastError = error;
                }
            }

            if (urls.length === 0) {
                console.error("Failed to resolve sound resources:", lastError);
                return;
            }

            soundUrlCache.set(cacheKey, urls);
            playWithUrls(urls);
        };
        void resolveSoundUrls();
    }
}
