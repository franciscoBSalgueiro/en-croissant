import { type Draft, produce } from "immer";
import { createStore, useStore } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { GameQuery, PlayerQuery, TournamentQuery } from "@/bindings";
import { MAX_ELO, type SuccessDatabaseInfo } from "@/utils/db";

export interface DatabaseViewStore {
    database?: SuccessDatabaseInfo;
    activeTab: "games" | "players" | "tournaments";
    games: {
        isFilterExpanded: boolean;
        query: GameQuery;
        selectedGame?: number;
    };
    players: {
        query: PlayerQuery;
        selectedPlayer?: string;
        activeTab: "overview" | "ratings" | "openings";
    };
    tournaments: {
        query: TournamentQuery;
        selectedTournament?: string;
        activeTab: "games" | "leaderboard";
    };

    setDatabase: (database: SuccessDatabaseInfo) => void;
    clearDatabase: () => void;
    setActiveTab: (mode: DatabaseViewStore["activeTab"]) => void;

    setGamesQuery: (filter: GameQuery) => void;
    setGamesSelectedGame: (game?: number) => void;
    toggleGamesOpenedSettings: () => void;

    setPlayersQuery: (filter: PlayerQuery) => void;
    setPlayersSelectedPlayer: (player?: string) => void;
    setPlayersActiveTab: (value: DatabaseViewStore["players"]["activeTab"]) => void;

    setTournamentsQuery: (query: TournamentQuery) => void;
    setTournamentsSelectedTournament: (tournament?: string) => void;
    setTournamentsActiveTab: (value: DatabaseViewStore["tournaments"]["activeTab"]) => void;
}

const defaultGamesState: DatabaseViewStore["games"] = {
    isFilterExpanded: false,
    selectedGame: undefined,
    query: {
        player1: undefined,
        range1: [0, MAX_ELO],
        player2: undefined,
        range2: [0, MAX_ELO],
        sides: "WhiteBlack",
        outcome: undefined,
        position: undefined,
        options: {
            sort: "date",
            direction: "desc",
            pageSize: 25,
            page: 1,
            skipCount: false,
        },
    },
};

const defaultPlayersState: DatabaseViewStore["players"] = {
    activeTab: "overview",
    query: {
        name: undefined,
        range: undefined,
        options: {
            page: 1,
            pageSize: 25,
            sort: "name",
            direction: "desc",
            skipCount: false,
        },
    },
};

const defaultTournamentState: DatabaseViewStore["tournaments"] = {
    activeTab: "games",
    query: {
        name: "",
        options: {
            page: 1,
            pageSize: 25,
            sort: "name",
            direction: "desc",
            skipCount: false,
        },
    },
};

export const activeDatabaseViewStore = createStore<DatabaseViewStore>()(
    persist(
        (set) => ({
            activeTab: "games",
            games: defaultGamesState,
            players: defaultPlayersState,
            tournaments: defaultTournamentState,

            setDatabase: (database: SuccessDatabaseInfo) => {
                set(
                    produce((state: Draft<DatabaseViewStore>) => {
                        state.database = database;
                        state.games = defaultGamesState;
                        state.players = defaultPlayersState;
                        state.tournaments = defaultTournamentState;
                    }),
                );
            },
            clearDatabase: () => {
                set(
                    produce((state: Draft<DatabaseViewStore>) => {
                        state.database = undefined;
                        state.games = defaultGamesState;
                        state.players = defaultPlayersState;
                        state.tournaments = defaultTournamentState;
                        state.activeTab = "games";
                    }),
                );
            },

            setActiveTab: (mode: DatabaseViewStore["activeTab"]) => {
                set(
                    produce((state: Draft<DatabaseViewStore>) => {
                        state.activeTab = mode;
                    }),
                );
            },
            setGamesQuery: (query) => {
                set(
                    produce((state: Draft<DatabaseViewStore>) => {
                        state.games.query = query;
                    }),
                );
            },
            setGamesSelectedGame: (game) => {
                set(
                    produce((state: Draft<DatabaseViewStore>) => {
                        state.games.selectedGame = game;
                    }),
                );
            },
            toggleGamesOpenedSettings: () => {
                set(
                    produce((state: Draft<DatabaseViewStore>) => {
                        state.games.isFilterExpanded = !state.games.isFilterExpanded;
                    }),
                );
            },

            setPlayersQuery: (query: PlayerQuery) => {
                set(
                    produce((state: Draft<DatabaseViewStore>) => {
                        state.players.query = query;
                    }),
                );
            },
            setPlayersActiveTab: (value: DatabaseViewStore["players"]["activeTab"]) => {
                set(
                    produce((state: Draft<DatabaseViewStore>) => {
                        state.players.activeTab = value;
                    }),
                );
            },
            setPlayersSelectedPlayer: (player?: string) => {
                set(
                    produce((state: Draft<DatabaseViewStore>) => {
                        state.players.selectedPlayer = player;
                    }),
                );
            },

            setTournamentsQuery: (query: TournamentQuery) => {
                set(
                    produce((state: Draft<DatabaseViewStore>) => {
                        state.tournaments.query = query;
                    }),
                );
            },
            setTournamentsSelectedTournament: (tournament?: string) => {
                set(
                    produce((state: Draft<DatabaseViewStore>) => {
                        state.tournaments.selectedTournament = tournament;
                    }),
                );
            },
            setTournamentsActiveTab: (value: DatabaseViewStore["tournaments"]["activeTab"]) => {
                set(
                    produce((state: Draft<DatabaseViewStore>) => {
                        state.tournaments.activeTab = value;
                    }),
                );
            },
        }),
        {
            name: "database-view",
            storage: createJSONStorage(() => sessionStorage),
        },
    ),
);

export function useActiveDatabaseViewStore(): DatabaseViewStore;
export function useActiveDatabaseViewStore<T>(selector: (state: DatabaseViewStore) => T): T;
export function useActiveDatabaseViewStore<T>(selector?: (state: DatabaseViewStore) => T) {
    return useStore(activeDatabaseViewStore, selector!);
}
