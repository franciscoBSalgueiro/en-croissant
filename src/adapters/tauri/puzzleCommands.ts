import { commands } from "@/bindings";

export const puzzleCommands = {
    getPuzzleThemes: (...args: Parameters<typeof commands.getPuzzleThemes>) =>
        commands.getPuzzleThemes(...args),
    getPuzzle: (...args: Parameters<typeof commands.getPuzzle>) => commands.getPuzzle(...args),
    getThemesForPuzzle: (...args: Parameters<typeof commands.getThemesForPuzzle>) =>
        commands.getThemesForPuzzle(...args),
    deletePuzzleDatabase: (...args: Parameters<typeof commands.deletePuzzleDatabase>) =>
        commands.deletePuzzleDatabase(...args),
};
