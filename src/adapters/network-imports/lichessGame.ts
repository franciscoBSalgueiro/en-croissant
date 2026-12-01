import type { LichessGamePort, NetworkHttpPort } from "@/application/network-imports/ports";

export function createLichessGameAdapter(http: NetworkHttpPort): LichessGamePort {
    return {
        async getGame(gameId) {
            const response = await http.get(
                `https://lichess.org/game/export/${gameId.slice(0, 8)}`,
            );
            if (!response.ok) {
                throw new Error(`Failed to load lichess game ${gameId} - ${response.statusText}`);
            }
            return response.text();
        },
    };
}
