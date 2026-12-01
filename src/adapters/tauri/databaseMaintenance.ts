import { commands } from "@/bindings";

export const databaseMaintenance = {
    convertLegacyDatabase: (...args: Parameters<typeof commands.convertLegacyDatabase>) =>
        commands.convertLegacyDatabase(...args),
    convertPgn: (...args: Parameters<typeof commands.convertPgn>) => commands.convertPgn(...args),
    exportToPgn: (...args: Parameters<typeof commands.exportToPgn>) =>
        commands.exportToPgn(...args),
    compactDatabase: (...args: Parameters<typeof commands.compactDatabase>) =>
        commands.compactDatabase(...args),
    mergePlayers: (...args: Parameters<typeof commands.mergePlayers>) =>
        commands.mergePlayers(...args),
    editDbInfo: (...args: Parameters<typeof commands.editDbInfo>) => commands.editDbInfo(...args),
    deleteDuplicatedGames: (...args: Parameters<typeof commands.deleteDuplicatedGames>) =>
        commands.deleteDuplicatedGames(...args),
    deleteEmptyGames: (...args: Parameters<typeof commands.deleteEmptyGames>) =>
        commands.deleteEmptyGames(...args),
};
