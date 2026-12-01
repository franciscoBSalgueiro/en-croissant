import { INITIAL_FEN } from "chessops/fen";

export type StartGameColor = "white" | "black" | "random";

export type StartGameMode =
    | { t: "Depth" | "Time" | "Nodes"; c: number }
    | { t: "PlayersTime"; c: { white: number; black: number; winc: number; binc: number } }
    | { t: "Infinite" };

export type StartGameEngineOption = {
    name: string;
    value: string | number | boolean | null;
};

export type StartGameOpponent =
    | {
          type: "human";
          name?: string;
          timeControl?: { seconds: number; increment?: number };
      }
    | {
          type: "engine";
          name?: string;
          path?: string;
          elo?: number | null;
          settings?: StartGameEngineOption[];
          go: StartGameMode;
          timeControl?: { seconds: number; increment?: number };
      };

export type StartGamePlayerConfig =
    | { type: "human"; name: string }
    | {
          type: "engine";
          name: string;
          path: string;
          options: { name: string; value: string }[];
          go: StartGameMode | null;
      };

export type StartGameConfig = {
    white: StartGamePlayerConfig;
    black: StartGamePlayerConfig;
    whiteTimeControl: { initialTime: number; increment: number } | null;
    blackTimeControl: { initialTime: number; increment: number } | null;
    initialFen: string | null;
    initialMoves: string[];
    openingBook: { path: string; maxPly: number } | null;
};

export type StartedGameState = {
    initialFen: string;
    moves: { uci: string; clock: bigint | null }[];
    whiteTime: bigint | null;
    blackTime: bigint | null;
    whitePlayer: string;
    blackPlayer: string;
};

export interface StartGamePort {
    start(gameId: string, config: StartGameConfig): Promise<StartedGameState>;
}

export interface StartGameInput {
    activeTabId: string | null;
    color: StartGameColor;
    first: StartGameOpponent;
    second: StartGameOpponent;
    initialFen: string;
    initialMoves: string[];
    openingBook: { enabled: boolean; path: string | null; maxPly: number };
}

export interface StartGameDependencies {
    random?: () => number;
    now?: () => Date;
    onStarting?(
        gameId: string,
        players: { white: StartGameOpponent; black: StartGameOpponent },
    ): void;
}

export interface StartedGameResult {
    gameId: string;
    players: { white: StartGameOpponent; black: StartGameOpponent };
    state: StartedGameState;
    headers: {
        white: string;
        black: string;
        event: string;
        site: string;
        date: string;
        time: string;
        orientation: "white" | "black";
        white_elo?: number | null;
        black_elo?: number | null;
        time_control: string | undefined;
        white_time_control?: string;
        black_time_control?: string;
        fen: string;
    };
    tabName: string;
}

function assignPlayers(
    color: StartGameColor,
    first: StartGameOpponent,
    second: StartGameOpponent,
    random: () => number,
) {
    const firstIsWhite = color === "random" ? random() > 0.5 : color === "white";
    return firstIsWhite ? { white: first, black: second } : { white: second, black: first };
}

function playerConfig(settings: StartGameOpponent): StartGamePlayerConfig {
    if (settings.type === "human") return { type: "human", name: settings.name ?? "Player" };
    return {
        type: "engine",
        name: settings.name ?? "Engine",
        path: settings.path ?? "",
        options: (settings.settings ?? [])
            .filter((option) => option.name !== "MultiPV")
            .map(({ name, value }) => ({ name, value: value?.toString() ?? "" })),
        go: settings.timeControl ? null : settings.go,
    };
}

function timeControl(settings: StartGameOpponent) {
    const control = settings.timeControl;
    return control ? { initialTime: control.seconds, increment: control.increment ?? 0 } : null;
}

function formatTimeControl({ timeControl: control }: StartGameOpponent): string {
    if (!control) return "-";
    const seconds = control.seconds / 1000;
    const increment = (control.increment ?? 0) / 1000;
    return increment ? `${seconds}+${increment}` : `${seconds}`;
}

export async function startGame(
    input: StartGameInput,
    port: StartGamePort,
    deps: StartGameDependencies = {},
): Promise<StartedGameResult> {
    const players = assignPlayers(
        input.color,
        input.first,
        input.second,
        deps.random ?? Math.random,
    );
    const gameId = `${input.activeTabId}-game`;
    deps.onStarting?.(gameId, players);
    const openingBook =
        input.openingBook.enabled && input.openingBook.path
            ? { path: input.openingBook.path, maxPly: Math.max(1, input.openingBook.maxPly) }
            : null;
    const config: StartGameConfig = {
        white: playerConfig(players.white),
        black: playerConfig(players.black),
        whiteTimeControl: timeControl(players.white),
        blackTimeControl: timeControl(players.black),
        initialFen: input.initialFen === INITIAL_FEN ? null : input.initialFen,
        initialMoves: input.initialMoves,
        openingBook,
    };
    const state = await port.start(gameId, config);
    const whiteEngine = players.white.type === "engine";
    const blackEngine = players.black.type === "engine";
    const whiteTimeControl = formatTimeControl(players.white);
    const blackTimeControl = formatTimeControl(players.black);
    const iso = (deps.now ?? (() => new Date()))().toISOString();
    const headers: StartedGameResult["headers"] = {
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
        ...(players.white.type === "engine" && { white_elo: players.white.elo }),
        ...(players.black.type === "engine" && { black_elo: players.black.elo }),
        time_control:
            whiteTimeControl === blackTimeControl && whiteTimeControl !== "-"
                ? whiteTimeControl
                : undefined,
        ...(whiteTimeControl !== blackTimeControl && {
            white_time_control: whiteTimeControl,
            black_time_control: blackTimeControl,
        }),
        fen: state.initialFen,
    };

    return {
        gameId,
        players,
        state,
        headers,
        tabName: `${state.whitePlayer} vs. ${state.blackPlayer}`,
    };
}
