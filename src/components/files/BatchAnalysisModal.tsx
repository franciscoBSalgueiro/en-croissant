import {
  Alert,
  Button,
  Checkbox,
  Group,
  Modal,
  Progress,
  ScrollArea,
  Stack,
  Text,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { IconZoomCheck } from "@tabler/icons-react";
import { useAtom, useAtomValue } from "jotai";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ReportSettingsFields } from "@/components/panels/analysis/ReportSettingsFields";
import {
  reportSettingsAtom,
  type ReportSettings,
} from "@/components/panels/analysis/reportSettings";
import { useProgress } from "@/hooks/useProgress";
import { enginesAtom, referenceDbAtom, tabsAtom } from "@/state/atoms";
import { cancelReport } from "@/state/store/reports";
import type { FileMetadata } from "./file";
import {
  analyzePgnFileInBatch,
  type BatchAnalysisProgress,
  type BatchAnalysisResult,
} from "@/utils/batchAnalysis";
import type { LocalEngine } from "@/utils/engines";

type Phase = "setup" | "running" | "done";

export function BatchAnalysisModal({
  file,
  onClose,
  onCompleted,
}: {
  file: FileMetadata;
  onClose: () => void;
  onCompleted?: () => void;
}) {
  const { t } = useTranslation();

  const engines = useAtomValue(enginesAtom);
  const referenceDb = useAtomValue(referenceDbAtom);
  const tabs = useAtomValue(tabsAtom);
  const [reportSettings, setReportSettings] = useAtom(reportSettingsAtom);

  const localEngines = useMemo(
    () => (engines ?? []).filter((engine): engine is LocalEngine => engine.type === "local"),
    [engines],
  );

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
        : !reportSettings.engine || !localEngines.some((item) => item.id === reportSettings.engine)
          ? localEngines[0].id
          : reportSettings.engine;

    form.setValues({ ...reportSettings, engine });
    // The form is intentionally updated from the persisted settings and available engines.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localEngines, reportSettings]);

  const [createBackup, setCreateBackup] = useState(true);
  const [phase, setPhase] = useState<Phase>("setup");
  const [cancelling, setCancelling] = useState(false);
  const [reportKey, setReportKey] = useState<string | null>(null);
  const [analysisId, setAnalysisId] = useState<string | null>(null);
  const [result, setResult] = useState<BatchAnalysisResult | null>(null);
  const cancelRef = useRef(false);
  const [progress, setProgress] = useState<BatchAnalysisProgress>({
    total: file.numGames,
    completed: 0,
    currentIndex: null,
    currentGame: null,
  });

  const { progress: engineProgress } = useProgress(analysisId ?? "");

  const isFileOpenInTab = tabs.some((tab) => {
    const origin = tab.gameOrigin;
    return (
      (origin.kind === "file" || origin.kind === "temp_file") && origin.file.path === file.path
    );
  });

  async function start() {
    const validation = form.validate();
    if (validation.hasErrors) return;

    setReportSettings(form.values);

    const engine = localEngines.find((item) => item.id === form.values.engine);
    const engineSettings = (engine?.settings ?? []).map((setting) => ({
      ...setting,
      value: setting.value?.toString() ?? "",
    }));

    setResult(null);
    setCancelling(false);
    cancelRef.current = false;
    setAnalysisId(null);
    setReportKey(null);
    setProgress({
      total: file.numGames,
      completed: 0,
      currentIndex: null,
      currentGame: null,
    });
    setPhase("running");

    const batchResult = await analyzePgnFileInBatch(
      file,
      {
        enginePath: engine?.path ?? "",
        engineSettings,
        goMode: form.values.goMode,
        showVariations: form.values.variations,
        annotateNovelties: form.values.novelty,
        referenceDb,
        reversed: form.values.reversed,
        createBackup,
      },
      {
        isCancelled: () => cancelRef.current,
        onProgress: setProgress,
        onReportKey: setReportKey,
        onAnalysisId: setAnalysisId,
      },
    );

    setResult(batchResult);
    setPhase("done");
    setReportKey(null);
    setAnalysisId(null);

    if (batchResult.completed > 0) {
      onCompleted?.();
    }
  }

  function cancel() {
    cancelRef.current = true;
    setCancelling(true);
    if (reportKey) cancelReport(reportKey);
  }

  const overallProgress =
    progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0;

  const currentGameLabel = progress.currentGame
    ? `${progress.currentGame.white} - ${progress.currentGame.black}`
    : t("Files.AnalyzeAll.Game", { index: (progress.currentIndex ?? 0) + 1 });

  return (
    <Modal
      opened
      onClose={() => {
        if (phase !== "running") onClose();
      }}
      title={t("Files.AnalyzeAll.Title")}
      closeOnClickOutside={false}
      closeOnEscape={phase !== "running"}
      withCloseButton={phase !== "running"}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void start();
        }}
      >
        <Stack gap="md">
          {phase === "setup" && (
            <>
              <Alert color="yellow" variant="light">
                {t("Files.AnalyzeAll.OverwriteWarning", { count: file.numGames })}
              </Alert>

              {isFileOpenInTab && (
                <Alert color="orange" variant="light">
                  {t("Files.AnalyzeAll.OpenTabsWarning")}
                </Alert>
              )}

              <Checkbox
                label={t("Files.AnalyzeAll.Backup")}
                checked={createBackup}
                onChange={(event) => setCreateBackup(event.currentTarget.checked)}
              />

              <ReportSettingsFields form={form} localEngines={localEngines} />

              <Group justify="right">
                <Button type="button" variant="default" onClick={onClose}>
                  {t("Common.Cancel")}
                </Button>
                <Button type="submit" leftSection={<IconZoomCheck size="1rem" />}>
                  {t("Files.AnalyzeAll.Start", { count: file.numGames })}
                </Button>
              </Group>
            </>
          )}

          {phase === "running" && (
            <>
              <Stack gap={4}>
                <Group justify="space-between" gap="xs">
                  <Text size="sm" fw={600} truncate>
                    {currentGameLabel}
                  </Text>
                  <Text size="sm" c="dimmed" style={{ flexShrink: 0 }}>
                    {t("Files.AnalyzeAll.Progress", {
                      current: Math.min((progress.currentIndex ?? 0) + 1, progress.total),
                      total: progress.total,
                    })}
                  </Text>
                </Group>
                <Progress value={overallProgress} />
                <Text size="xs" c="dimmed">
                  {t("Files.AnalyzeAll.CurrentGameProgress")}
                </Text>
                <Progress value={engineProgress} size="sm" />
              </Stack>

              <Group justify="right">
                <Button
                  type="button"
                  color="red"
                  variant="light"
                  loading={cancelling}
                  onClick={cancel}
                >
                  {t("Common.Cancel")}
                </Button>
              </Group>
            </>
          )}

          {phase === "done" && result && (
            <>
              <Stack gap="xs">
                {result.status === "completed" && (
                  <Alert color="green" variant="light">
                    {t("Files.AnalyzeAll.Completed", { count: result.completed })}
                  </Alert>
                )}
                {result.status === "cancelled" && (
                  <Alert color="yellow" variant="light">
                    {t("Files.AnalyzeAll.Cancelled", { count: result.completed })}
                  </Alert>
                )}
                {result.status === "failed" && (
                  <Alert color="red" variant="light">
                    {t("Files.AnalyzeAll.Failed", { count: result.failures.length })}
                  </Alert>
                )}

                {result.backupPath && (
                  <Text size="xs" c="dimmed" title={result.backupPath} truncate>
                    {t("Files.AnalyzeAll.BackupCreated", { path: result.backupPath })}
                  </Text>
                )}

                {result.failures.length > 0 && (
                  <ScrollArea h={150} offsetScrollbars>
                    <Stack gap={4}>
                      {result.failures.map((failure) => (
                        <Text key={`${failure.index}-${failure.error}`} size="xs">
                          {failure.index >= 0 ? `${failure.index + 1}. ` : ""}
                          {failure.name ? `${failure.name}: ` : ""}
                          {failure.error}
                        </Text>
                      ))}
                    </Stack>
                  </ScrollArea>
                )}
              </Stack>

              <Group justify="right">
                <Button type="button" onClick={onClose}>
                  {t("Files.AnalyzeAll.Close")}
                </Button>
              </Group>
            </>
          )}
        </Stack>
      </form>
    </Modal>
  );
}
