import { gameImports } from "@/presentation/gameImports";

export async function getGameFromUrl(url: string): Promise<string> {
    return gameImports.getGameFromUrl(url);
}
