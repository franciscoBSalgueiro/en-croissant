import { describe, expect, it } from "vitest";
import { fileMetadataSchema } from "./tabSchema";

describe("fileMetadataSchema", () => {
    it.each(["game", "repertoire", "tournament", "puzzle", "other"] as const)(
        "accepts the persisted %s file type",
        (type) => {
            expect(
                fileMetadataSchema.safeParse({
                    type: "file",
                    name: "collection.pgn",
                    path: "/games/collection.pgn",
                    numGames: 2,
                    metadata: { type, tags: [] },
                    lastModified: 1,
                }).success,
            ).toBe(true);
        },
    );
});
