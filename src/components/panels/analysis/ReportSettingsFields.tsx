import { Checkbox, Group, NumberInput, Select, Stack } from "@mantine/core";
import type { UseFormReturnType } from "@mantine/form";
import { useTranslation } from "react-i18next";
import type { LocalEngine } from "@/utils/engines";
import type { ReportSettings } from "./reportSettings";

export function ReportSettingsFields({
  form,
  localEngines,
}: {
  form: UseFormReturnType<ReportSettings>;
  localEngines: LocalEngine[];
}) {
  const { t } = useTranslation();

  return (
    <Stack>
      <Select
        allowDeselect={false}
        withAsterisk
        label={t("Common.Engine")}
        placeholder={t("Board.Analysis.SelectEngine")}
        data={
          localEngines.map((engine) => {
            return {
              value: engine.id,
              label: engine.name,
            };
          }) ?? []
        }
        {...form.getInputProps("engine")}
      />
      <Group wrap="nowrap">
        <Select
          allowDeselect={false}
          comboboxProps={{
            position: "bottom",
            middlewares: { flip: false, shift: false },
          }}
          data={[
            { label: t("GoMode.Depth"), value: "Depth" },
            { label: t("Board.Analysis.Time"), value: "Time" },
            { label: t("GoMode.Nodes"), value: "Nodes" },
          ]}
          value={form.values.goMode.t}
          onChange={(v) => {
            if (v === form.values.goMode.t) return;
            switch (v) {
              case "Depth":
                form.setFieldValue("goMode", { t: "Depth", c: 20 });
                break;
              case "Time":
                form.setFieldValue("goMode", { t: "Time", c: 500 });
                break;
              case "Nodes":
                form.setFieldValue("goMode", { t: "Nodes", c: 1000000 });
                break;
            }
          }}
        />
        <NumberInput
          min={1}
          value={form.values.goMode.c as number}
          onChange={(v) =>
            form.setFieldValue("goMode", {
              ...(form.values.goMode as any),
              c: (v || 1) as number,
            })
          }
        />
      </Group>

      <Checkbox
        label={t("Board.Analysis.Reversed")}
        description={t("Board.Analysis.Reversed.Desc")}
        {...form.getInputProps("reversed", { type: "checkbox" })}
      />

      <Checkbox
        label={t("Board.Analysis.AnnotateNovelties")}
        description={t("Board.Analysis.AnnotateNovelties.Desc")}
        {...form.getInputProps("novelty", { type: "checkbox" })}
      />

      <Checkbox
        label={t("Board.Analysis.ShowVariations")}
        description={t("Board.Analysis.ShowVariations.Desc")}
        {...form.getInputProps("variations", { type: "checkbox" })}
      />
    </Stack>
  );
}
