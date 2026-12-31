import { Button, Group, Modal, Stack } from "@mantine/core";
import { useForm } from "@mantine/form";
import { useAtom, useAtomValue } from "jotai";
import { memo, useContext, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import { enginesAtom, referenceDbAtom } from "@/state/atoms";
import { runReport } from "@/state/store/reports";
import type { LocalEngine } from "@/utils/engines";
import { ReportSettingsFields } from "./ReportSettingsFields";
import { reportSettingsAtom, type ReportSettings } from "./reportSettings";

function ReportModal({
  tab,
  reportingMode,
  closeReportingMode,
}: {
  tab: string;
  reportingMode: boolean;
  closeReportingMode: () => void;
}) {
  const { t } = useTranslation();

  const referenceDb = useAtomValue(referenceDbAtom);
  const engines = useAtomValue(enginesAtom);
  const localEngines = useMemo(
    () => (engines ?? []).filter((e): e is LocalEngine => e.type === "local"),
    [engines],
  );
  const store = useContext(TreeStateContext)!;

  const [reportSettings, setReportSettings] = useAtom(reportSettingsAtom);

  const form = useForm<ReportSettings>({
    initialValues: reportSettings,
    validate: {
      engine: (value) => {
        if (!value) return t("Board.Analysis.EngineRequired");
      },
      novelty: (value) => {
        if (value && !referenceDb) return t("Board.Analysis.RefDBRequired");
      },
    },
  });

  useEffect(() => {
    const engine =
      localEngines.length === 0
        ? ""
        : !reportSettings.engine || !localEngines.some((l) => l.id === reportSettings.engine)
          ? localEngines[0].id
          : reportSettings.engine;

    form.setValues({ ...reportSettings, engine });
  }, [localEngines, reportSettings]);

  async function analyze() {
    setReportSettings(form.values);
    closeReportingMode();
    const engine = localEngines.find((e) => e.id === form.values.engine);
    const engineSettings = (engine?.settings ?? []).map((s) => ({
      ...s,
      value: s.value?.toString() ?? "",
    }));

    await runReport(tab, store, {
      engine: engine?.path ?? "",
      engineSettings,
      goMode: form.values.goMode,
      showVariations: form.values.variations,
      settings: {
        annotateNovelties: form.values.novelty,
        referenceDb,
        reversed: form.values.reversed,
      },
    });
  }

  return (
    <Modal
      opened={reportingMode}
      onClose={closeReportingMode}
      title={t("Board.Analysis.GenerateReport")}
    >
      <form onSubmit={form.onSubmit(() => analyze())}>
        <Stack>
          <ReportSettingsFields form={form} localEngines={localEngines} />

          <Group justify="right">
            <Button type="submit">{t("Board.Analysis.Analyze")}</Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

export default memo(ReportModal);
