import { useAtomValue } from "jotai";
import { useEffect, useRef } from "react";
import { clockWarningsAtom, soundVolumeAtom } from "@/state/atoms";
import { clockSignal } from "@/utils/review";

export function useClockWarning(active: boolean, white: number | null, black: number | null) {
    const enabled = useAtomValue(clockWarningsAtom);
    const volume = useAtomValue(soundVolumeAtom);
    const previous = useRef<[number | null, number | null]>([null, null]);
    const audio = useRef<AudioContext | null>(null);
    useEffect(
        () => () => {
            void audio.current?.close();
            audio.current = null;
        },
        [],
    );
    useEffect(() => {
        const [w, b] = previous.current;
        previous.current = active ? [white, black] : [null, null];
        if (!active || !enabled || !volume || typeof AudioContext === "undefined") return;
        const signal = clockSignal(w, white) ?? clockSignal(b, black);
        if (!signal) return;
        const ctx = (audio.current ??= new AudioContext());
        if (ctx.state === "suspended") void ctx.resume().catch(() => {});
        const tone = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = ctx.currentTime;
        const end = start + (signal === "warning" ? 0.17 : 0.055);
        tone.frequency.value = signal === "warning" ? 740 : 520;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(volume * 0.09, start + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, end);
        tone.connect(gain).connect(ctx.destination);
        tone.start(start);
        tone.stop(end);
    }, [active, white, black, enabled, volume]);
}
