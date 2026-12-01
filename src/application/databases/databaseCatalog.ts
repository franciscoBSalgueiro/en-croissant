import type { DatabaseCatalogPort } from "./ports";
import type { DatabaseInfo } from "./types";

export async function listDatabases(
    port: DatabaseCatalogPort,
    directory: string,
): Promise<DatabaseInfo[]> {
    const entries = await port.listFiles(directory);
    const paths = entries
        .filter((entry) => /\.(duckdb|db3)$/i.test(entry.name ?? ""))
        .map((entry) => entry.name!);
    const results = await Promise.allSettled(
        paths.map(async (name) => {
            const path = await port.resolvePath(directory, name);
            return port.getDatabaseInfo(path);
        }),
    );
    return results
        .filter(
            (result): result is PromiseFulfilledResult<DatabaseInfo> =>
                result.status === "fulfilled",
        )
        .map((result) => result.value);
}

export function isDefaultDatabaseInstalled(databases: DatabaseInfo[], title: string): boolean {
    return databases.some(
        (database) =>
            database.type === "success" &&
            (database.title === title || database.filename === `${title}.duckdb`),
    );
}
