import { notifications } from "@mantine/notifications";
import { ask } from "@tauri-apps/plugin-dialog";
import { useAtomValue } from "jotai";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { sessionsAtom } from "@/state/atoms";
import { syncLichessStudy } from "@/utils/lichess/studySync";

export function useLichessStudySync() {
    const { t } = useTranslation();
    const sessions = useAtomValue(sessionsAtom);
    const token = sessions.find((s) => s.lichess?.accessToken)?.lichess?.accessToken;

    return useCallback(
        async ({
            studyId,
            chapterId,
            documentDir,
        }: {
            studyId: string;
            chapterId?: string;
            documentDir: string;
        }) => {
            const id = notifications.show({
                loading: true,
                autoClose: false,
                withCloseButton: false,
                message: t("Import.Study.Syncing"),
            });
            try {
                const result = await syncLichessStudy({
                    studyId,
                    chapterId,
                    documentDir,
                    token,
                    confirmOverwrite: (names) =>
                        ask(`${t("Import.Study.ConfirmOverwrite")}\n\n${names.join("\n")}`, {
                            title: t("Import.Study.ConfirmOverwriteTitle"),
                            kind: "warning",
                        }),
                });
                const lines = [
                    t("Import.Study.SyncResult", {
                        created: result.created.length,
                        updated: result.updated.length,
                        unchanged: result.unchanged.length,
                        skipped: result.skipped.length,
                    }),
                ];
                if (result.removedOnLichess.length > 0) {
                    lines.push(
                        t("Import.Study.RemovedOnLichess", {
                            count: result.removedOnLichess.length,
                        }),
                    );
                }
                if (result.startLost.length > 0) {
                    lines.push(`${t("Import.Study.StartLost")} ${result.startLost.join(", ")}`);
                }
                notifications.update({
                    id,
                    loading: false,
                    autoClose: 8000,
                    withCloseButton: true,
                    color:
                        result.skipped.length ||
                        result.removedOnLichess.length ||
                        result.startLost.length
                            ? "yellow"
                            : "green",
                    title: result.studyName,
                    message: lines.join("\n"),
                });
                return result;
            } catch (e) {
                notifications.update({
                    id,
                    loading: false,
                    autoClose: 8000,
                    withCloseButton: true,
                    color: "red",
                    title: t("Error.Title"),
                    message: e instanceof Error ? e.message : String(e),
                });
                return null;
            }
        },
        [t, token],
    );
}
