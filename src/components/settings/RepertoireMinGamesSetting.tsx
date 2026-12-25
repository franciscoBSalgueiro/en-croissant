import { Group, NumberInput, Select } from "@mantine/core";
import { useAtom } from "jotai";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { coverageMinGamesAtom } from "@/state/atoms";

type Preset = "standard" | "essential" | "deep" | "custom";

function presetFor(minGames: number): Preset {
  if (minGames === 50) return "standard";
  if (minGames === 20) return "deep";
  if (minGames === 200) return "essential";
  return "custom";
}

export default function RepertoireMinGamesSetting() {
  const { t } = useTranslation();
  const [minGames, setMinGames] = useAtom(coverageMinGamesAtom);
  // Track an explicit "custom" choice; otherwise derive the preset from minGames.
  const [customSelected, setCustomSelected] = useState(false);
  const preset: Preset = customSelected ? "custom" : presetFor(minGames);

  return (
    <Group wrap="nowrap">
      <Select
        w={200}
        allowDeselect={false}
        data={[
          {
            value: "essential",
            label: `${t("Settings.Repertoire.Essential")} (200)`,
          },
          {
            value: "standard",
            label: `${t("Settings.Repertoire.Standard")} (50)`,
          },
          { value: "deep", label: `${t("Settings.Repertoire.Deep")} (20)` },
          { value: "custom", label: t("Settings.Repertoire.Custom") },
        ]}
        value={preset}
        onChange={(val) => {
          if (val === "essential") setMinGames(200);
          else if (val === "standard") setMinGames(50);
          else if (val === "deep") setMinGames(20);
          setCustomSelected(val === "custom");
        }}
      />
      {preset === "custom" && (
        <NumberInput
          w={100}
          value={minGames}
          onChange={(val) => setMinGames(Number(val) || 50)}
          min={1}
          allowNegative={false}
          allowDecimal={false}
        />
      )}
    </Group>
  );
}
