import type { LichessAccount, LichessAccountPort } from "@/application/accounts/ports";
import type { NetworkHttpPort } from "@/application/network-imports/ports";

export function createLichessAccountAdapter(deps: {
    http: NetworkHttpPort;
    headers(extra?: Record<string, string>): Record<string, string>;
}): LichessAccountPort {
    return {
        async getAccount({ username, token }) {
            const url = token
                ? "https://lichess.org/api/account"
                : `https://lichess.org/api/user/${username}`;
            const headers = token
                ? deps.headers({ Authorization: `Bearer ${token}` })
                : deps.headers();
            const response = await deps.http.get(url, headers);
            if (!response.ok) {
                return { kind: "not_found", status: response.status, url: response.url };
            }
            return { kind: "ok", account: (await response.json()) as LichessAccount };
        },
    };
}
