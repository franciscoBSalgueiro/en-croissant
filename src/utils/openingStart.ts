import type { OpeningCatalogEntry } from "@/bindings";
import { INITIAL_FEN } from "chessops/fen";

export type OpeningStartSelection = {
    family: string;
    openingId: string;
};

export type OpeningFamily = {
    name: string;
    ecoCodes: string[];
    defaultOpening: OpeningCatalogEntry;
    variants: OpeningCatalogEntry[];
};

export function groupOpeningCatalog(openings: OpeningCatalogEntry[]): OpeningFamily[] {
    const grouped = new Map<string, OpeningCatalogEntry[]>();
    for (const opening of openings) {
        const familyOpenings = grouped.get(opening.family) ?? [];
        familyOpenings.push(opening);
        grouped.set(opening.family, familyOpenings);
    }

    return [...grouped.entries()]
        .map(([name, familyOpenings]) => {
            familyOpenings.sort(
                (a, b) => a.name.localeCompare(b.name) || a.eco.localeCompare(b.eco),
            );
            const defaultOpening =
                familyOpenings.find((opening) => opening.name === name) ??
                [...familyOpenings].sort(
                    (a, b) => a.moves.length - b.moves.length || a.name.localeCompare(b.name),
                )[0];

            return {
                name,
                ecoCodes: [...new Set(familyOpenings.map((opening) => opening.eco))].sort(),
                defaultOpening,
                variants: familyOpenings.filter((opening) => opening.id !== defaultOpening.id),
            };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
}

export function resolveOpeningSelection(
    families: OpeningFamily[],
    selection: OpeningStartSelection | null,
): OpeningCatalogEntry | null {
    if (!selection) return null;

    const family = families.find((entry) => entry.name === selection.family);
    if (!family) return null;

    return (
        [family.defaultOpening, ...family.variants].find(
            (opening) => opening.id === selection.openingId,
        ) ?? null
    );
}

export function makeOpeningGameStart(
    opening: OpeningCatalogEntry | null,
    currentFen: string,
    currentMoves: string[],
): {
    initialFen: string | null;
    initialMoves: string[];
} {
    if (opening) {
        return { initialFen: null, initialMoves: [...opening.moves] };
    }

    return {
        initialFen: currentFen === INITIAL_FEN ? null : currentFen,
        initialMoves: [...currentMoves],
    };
}
