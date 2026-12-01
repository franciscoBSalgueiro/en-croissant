import { MantineProvider } from "@mantine/core";
import { Provider, createStore } from "jotai";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LocalEngine } from "@/utils/engines";
import { EnginesSelect } from "./EnginesSelect";

const holder = vi.hoisted(() => ({ engines: null as unknown }));

vi.mock("@/state/atoms", async () => {
    const { atom } = await import("jotai");
    return { enginesAtom: atom(() => holder.engines) };
});

function localEngine(id: string, name: string): LocalEngine {
    return {
        type: "local",
        id,
        name,
        version: "1.0.0",
        path: `/usr/bin/${id}`,
    };
}

const remoteEngine = {
    type: "lichess",
    id: "lichess-1",
    name: "Lichess",
    url: "https://lichess.org/api/engines",
};

let container: HTMLDivElement | null = null;
let root: Root | null = null;
let currentEngine: LocalEngine | null = null;
let currentSetEngine: ((engine: LocalEngine | null) => void) | null = null;
let store: ReturnType<typeof createStore> | null = null;

function renderComponent() {
    root!.render(
        <Provider store={store!}>
            <MantineProvider>
                <EnginesSelect engine={currentEngine} setEngine={currentSetEngine!} />
            </MantineProvider>
        </Provider>,
    );
}

function mount(
    engine: LocalEngine | null,
    setEngine: (engine: LocalEngine | null) => void,
    engines: unknown,
) {
    holder.engines = engines;
    currentEngine = engine;
    currentSetEngine = setEngine;
    store = createStore();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    return act(async () => {
        renderComponent();
    });
}

async function rerender(engine: LocalEngine | null) {
    currentEngine = engine;
    await act(async () => {
        renderComponent();
    });
}

function hiddenInputValue(): string {
    const input = container!.querySelector('input[type="hidden"]');
    return (input as HTMLInputElement | null)?.value ?? "";
}

async function unmount() {
    if (root) {
        const current = root;
        root = null;
        await act(async () => {
            current.unmount();
        });
    }
    container?.remove();
    container = null;
}

const originalScrollIntoView = Element.prototype.scrollIntoView;

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal(
        "matchMedia",
        (media: string) => Object.assign(new EventTarget(), { media, matches: false }),
    );
    Element.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal(
        "ResizeObserver",
        class {
            observe() {}
            unobserve() {}
            disconnect() {}
        },
    );
});

afterEach(async () => {
    await unmount();
    Element.prototype.scrollIntoView = originalScrollIntoView;
    vi.unstubAllGlobals();
});

describe("EnginesSelect", () => {
    it("should select the first local engine when none is selected", async () => {
        const engines = [localEngine("a", "Stockfish"), localEngine("b", "Komodo")];
        const setEngine = vi.fn();

        await mount(null, setEngine, [remoteEngine, ...engines]);

        expect(setEngine).toHaveBeenCalledTimes(1);
        expect(setEngine).toHaveBeenCalledWith(engines[0]);
    });

    it("should pass the selected engine id to the hidden input", async () => {
        const engines = [localEngine("a", "Stockfish"), localEngine("b", "Komodo")];
        const setEngine = vi.fn();

        await mount(engines[0], setEngine, engines);

        expect(hiddenInputValue()).toBe("a");
    });

    it("should pass an empty hidden input when no engine is selected", async () => {
        const engines = [localEngine("a", "Stockfish")];
        const setEngine = vi.fn();

        await mount(null, setEngine, engines);

        expect(hiddenInputValue()).toBe("");
    });

    it("should re-sync the engine when the engine prop changes", async () => {
        const engines = [localEngine("a", "Stockfish"), localEngine("b", "Komodo")];
        const stale = { ...engines[0] };
        const setEngine = vi.fn();

        await mount(null, setEngine, engines);
        expect(setEngine).toHaveBeenCalledTimes(1);

        await rerender(stale);

        expect(setEngine).toHaveBeenCalledTimes(2);
        expect(setEngine).toHaveBeenLastCalledWith(engines[0]);
    });

    it("should not call setEngine when clicking the already-selected option", async () => {
        const engines = [localEngine("a", "Stockfish"), localEngine("b", "Komodo")];
        const setEngine = vi.fn();

        await mount(engines[0], setEngine, engines);

        const combobox = container!.querySelector('[role="combobox"]');
        await act(async () => {
            combobox!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        });

        const stockfishOption = [...document.querySelectorAll('[role="option"]')].find(
            (o) => o.textContent?.trim() === "Stockfish",
        );
        expect(stockfishOption).toBeDefined();

        await act(async () => {
            stockfishOption!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        });

        expect(setEngine).not.toHaveBeenCalled();
    });

    it("should not call setEngine when the selected engine is unchanged", async () => {
        const engines = [localEngine("a", "Stockfish"), localEngine("b", "Komodo")];
        const setEngine = vi.fn();

        await mount(engines[0], setEngine, engines);

        expect(setEngine).not.toHaveBeenCalled();
    });

    it("should sync the selected engine to the latest object from the list", async () => {
        const engines = [localEngine("a", "Stockfish"), localEngine("b", "Komodo")];
        const stale = { ...engines[0] };
        const setEngine = vi.fn();

        await mount(stale, setEngine, engines);

        expect(setEngine).toHaveBeenCalledTimes(1);
        expect(setEngine).toHaveBeenCalledWith(engines[0]);
    });

    it("should not call setEngine when the selected engine is no longer local", async () => {
        const engines = [localEngine("a", "Stockfish"), localEngine("b", "Komodo")];
        const stale = { ...localEngine("gone", "Removed") };
        const setEngine = vi.fn();

        await mount(stale, setEngine, engines);

        expect(setEngine).not.toHaveBeenCalled();
    });

    it("should render an empty select when the engines atom yields no list", async () => {
        const setEngine = vi.fn();

        await mount(null, setEngine, null);

        expect(setEngine).not.toHaveBeenCalled();
        expect(container!.querySelector('[role="combobox"]')).not.toBeNull();
    });

    it("should not call setEngine when there are no local engines", async () => {
        const setEngine = vi.fn();

        await mount(null, setEngine, [remoteEngine]);

        expect(setEngine).not.toHaveBeenCalled();
    });

    it("should offer only local engines as options", async () => {
        const engines = [localEngine("a", "Stockfish"), localEngine("b", "Komodo")];
        const setEngine = vi.fn();

        await mount(engines[0], setEngine, [remoteEngine, ...engines]);

        const combobox = container!.querySelector('[role="combobox"]');
        expect(combobox).not.toBeNull();

        await act(async () => {
            combobox!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        });

        const options = [...document.querySelectorAll('[role="option"]')].map((o) =>
            o.textContent?.trim(),
        );
        expect(options).toContain("Stockfish");
        expect(options).toContain("Komodo");
        expect(options).not.toContain("Lichess");
    });

    it("should call setEngine with the picked engine on change", async () => {
        const engines = [localEngine("a", "Stockfish"), localEngine("b", "Komodo")];
        const setEngine = vi.fn();

        await mount(engines[0], setEngine, engines);

        const combobox = container!.querySelector('[role="combobox"]');
        await act(async () => {
            combobox!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        });

        const komodoOption = [...document.querySelectorAll('[role="option"]')].find(
            (o) => o.textContent?.trim() === "Komodo",
        );
        expect(komodoOption).toBeDefined();

        await act(async () => {
            komodoOption!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        });

        expect(setEngine).toHaveBeenCalledWith(engines[1]);
    });
});
