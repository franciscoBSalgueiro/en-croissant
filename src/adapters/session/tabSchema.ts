import { z } from "zod";
import type { FileType } from "@/application/files/types";
import type { Tab } from "@/application/tabs/types";

const fileTypeSchema = z.enum(["repertoire", "game", "tournament", "puzzle", "other"]);

export const fileInfoMetadataSchema = z.object({
    type: fileTypeSchema,
    tags: z.array(z.string()),
});

export const fileMetadataSchema = z.object({
    type: z.literal("file"),
    name: z.string(),
    path: z.string(),
    numGames: z.number(),
    metadata: fileInfoMetadataSchema,
    lastModified: z.number(),
});

const gameOriginSchema = z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("none") }),
    z.object({
        kind: z.literal("file"),
        file: fileMetadataSchema,
        gameNumber: z.number(),
    }),
    z.object({
        kind: z.literal("temp_file"),
        file: fileMetadataSchema,
        gameNumber: z.number(),
    }),
    z.object({
        kind: z.literal("database"),
        database: z.string(),
        gameId: z.number(),
    }),
]);

export const tabSchema = z.object({
    name: z.string(),
    value: z.string(),
    type: z.enum(["new", "play", "analysis", "puzzles"]),
    gameOrigin: gameOriginSchema,
});

type Equal<A, B> =
    (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Assert<T extends true> = T;
type PersistedTabMatchesApplicationTab = Assert<Equal<z.infer<typeof tabSchema>, Tab>>;
type PersistedFileTypeMatchesApplicationFileType = Assert<
    Equal<z.infer<typeof fileTypeSchema>, FileType>
>;

export type PersistedTab = z.infer<typeof tabSchema>;
