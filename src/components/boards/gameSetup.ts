import { INITIAL_FEN } from "chessops/fen";
import type { GameConfig, PlayerConfig } from "@/bindings";
import type { GameInputColor } from "@/state/atoms";
import type { GameHeaders } from "@/utils/treeReducer";
import type { OpponentSettings } from "./OpponentForm";

type Players = Record<"white" | "black", OpponentSettings>;

export function assignPlayers(
    color: GameInputColor,
    first: OpponentSettings,
    second: OpponentSettings,
): Players {
    const firstIsWhite = color === "random" ? Math.random() > 0.5 : color === "white";
    return firstIsWhite ? { white: first, black: second } : { white: second, black: first };
}

function playerConfig(settings: OpponentSettings): PlayerConfig {
    if (settings.type === "human") return { type: "human", name: settings.name ?? "Player" };
    return {
        type: "engine",
        name: settings.engine?.name ?? "Engine",
        path: settings.engine?.path ?? "",
        options: (settings.engineSettings ?? settings.engine?.settings ?? [])
            .filter((option) => option.name !== "MultiPV")
            .map(({ name, value }) => ({ name, value: value?.toString() ?? "" })),
        go: settings.timeControl ? null : settings.go,
    };
}

function timeControl(settings: OpponentSettings) {
    const control = settings.timeControl;
    return control ? { initialTime: control.seconds, increment: control.increment ?? 0 } : null;
}

export function gameConfig(
    players: Players,
    fen: string,
    moves: string[],
    openingBook: { path: string; maxPly: number } | null,
): GameConfig {
    // The Tauri command takes JSON numbers for these bounded settings; bigint is not JSON-serializable.
    return {
        white: playerConfig(players.white),
        black: playerConfig(players.black),
        whiteTimeControl: timeControl(players.white),
        blackTimeControl: timeControl(players.black),
        initialFen: fen === INITIAL_FEN ? null : fen,
        initialMoves: moves,
        openingBook,
    } as GameConfig;
}

function formatTimeControl({ timeControl }: OpponentSettings): string {
    if (!timeControl) return "-";
    const seconds = timeControl.seconds / 1000;
    const increment = (timeControl.increment ?? 0) / 1000;
    return increment ? `${seconds}+${increment}` : `${seconds}`;
}

function timeControlHeaders(players: Players): Partial<GameHeaders> {
    const white = formatTimeControl(players.white);
    const black = formatTimeControl(players.black);
    return white === black
        ? { time_control: white === "-" ? undefined : white }
        : { time_control: undefined, white_time_control: white, black_time_control: black };
}

type HeaderSource = { whitePlayer: string; blackPlayer: string; initialFen: string };

export function startedGameHeaders(
    players: Players,
    state: HeaderSource,
    now: Date,
): Partial<GameHeaders> {
    const whiteEngine = players.white.type === "engine";
    const blackEngine = players.black.type === "engine";
    const iso = now.toISOString();
    return {
        white: state.whitePlayer,
        black: state.blackPlayer,
        event:
            whiteEngine && blackEngine
                ? "Engine Match"
                : whiteEngine || blackEngine
                  ? "Player vs Engine"
                  : "Player Match",
        site: "En Croissant",
        date: iso.slice(0, 10).replace(/-/g, "."),
        time: iso.slice(11, 19),
        orientation: whiteEngine && !blackEngine ? "black" : "white",
        ...(players.white.type === "engine" && { white_elo: players.white.engine?.elo }),
        ...(players.black.type === "engine" && { black_elo: players.black.engine?.elo }),
        ...timeControlHeaders(players),
        fen: state.initialFen,
    };
}
