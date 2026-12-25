import { Checkbox, Select, Stack, Text } from "@mantine/core";
import { useAtom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { OpeningCatalogEntry } from "@/bindings";
import {
  groupOpeningCatalog,
  resolveOpeningSelection,
  type OpeningStartSelection,
} from "@/utils/openingStart";

export const gameOpeningStartSelectionAtom = atomWithStorage<OpeningStartSelection | null>(
  "game-opening-start-selection",
  null,
);

export function OpeningStartSelector({
  catalog,
  loading,
  error,
  disabled = false,
}: {
  catalog: OpeningCatalogEntry[] | undefined;
  loading: boolean;
  error: unknown;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [selection, setSelection] = useAtom(gameOpeningStartSelectionAtom);
  const families = useMemo(() => groupOpeningCatalog(catalog ?? []), [catalog]);
  const selectedFamily = families.find((family) => family.name === selection?.family);
  const selectedOpening = resolveOpeningSelection(families, selection);
  const isEnabled = selection !== null;
  const familyOptions = useMemo(
    () =>
      families.map((family) => ({
        value: family.name,
        label: `${family.name} (${family.ecoCodes.join(", ")})`,
      })),
    [families],
  );
  const variantOptions = useMemo(() => {
    const variantCounts = new Map<string, number>();
    const variantIndexes = new Map<string, number>();
    for (const opening of selectedFamily?.variants ?? []) {
      const key = `${opening.eco}:${opening.name}`;
      variantCounts.set(key, (variantCounts.get(key) ?? 0) + 1);
    }

    return (selectedFamily?.variants ?? []).map((opening) => {
      const key = `${opening.eco}:${opening.name}`;
      const index = (variantIndexes.get(key) ?? 0) + 1;
      variantIndexes.set(key, index);
      const suffix =
        (variantCounts.get(key) ?? 0) > 1
          ? ` — ${t("Board.Opponent.OpeningLine", { number: index })}`
          : "";
      return {
        value: opening.id,
        label: `${opening.variant ?? opening.name} (${opening.eco})${suffix}`,
      };
    });
  }, [selectedFamily, t]);

  function chooseFamily(name: string | null) {
    if (!name) {
      setSelection(null);
      return;
    }
    const family = families.find((entry) => entry.name === name);
    if (family) {
      setSelection({ family: family.name, openingId: family.defaultOpening.id });
    }
  }

  function chooseVariant(id: string | null) {
    if (!selectedFamily) return;
    setSelection({
      family: selectedFamily.name,
      openingId: id ?? selectedFamily.defaultOpening.id,
    });
  }

  return (
    <Stack gap="xs">
      <Checkbox
        label={t("Board.Opponent.StartFromOpening")}
        checked={isEnabled}
        disabled={
          disabled ||
          loading ||
          (!isEnabled && ((error !== undefined && error !== null) || families.length === 0))
        }
        onChange={(event) => {
          if (event.currentTarget.checked) {
            const firstFamily = families[0];
            if (firstFamily) {
              setSelection({
                family: firstFamily.name,
                openingId: firstFamily.defaultOpening.id,
              });
            }
          } else {
            setSelection(null);
          }
        }}
      />
      {error !== undefined && error !== null && (
        <Text size="sm" c="red">
          {t("Board.Opponent.OpeningCatalogError")}
        </Text>
      )}
      {isEnabled && !loading && selectedFamily && (
        <>
          <Select
            label={t("Board.Opponent.OpeningFamily")}
            searchable
            data={familyOptions}
            value={selectedFamily.name}
            onChange={chooseFamily}
            disabled={disabled}
          />
          <Select
            label={t("Board.Opponent.OpeningVariant")}
            placeholder={selectedFamily.defaultOpening.name}
            searchable
            clearable
            data={variantOptions}
            value={
              selectedOpening?.id === selectedFamily.defaultOpening.id
                ? null
                : (selectedOpening?.id ?? null)
            }
            onChange={chooseVariant}
            disabled={disabled}
          />
        </>
      )}
      {isEnabled && !loading && !selectedFamily && (
        <Text size="sm" c="red">
          {t("Board.Opponent.OpeningSelectionUnavailable")}
        </Text>
      )}
      {loading && <Text size="sm">{t("Board.Opponent.LoadingOpenings")}</Text>}
    </Stack>
  );
}
