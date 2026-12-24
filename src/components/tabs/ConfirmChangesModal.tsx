import { Button, Group, Modal, Stack, Text } from "@mantine/core";
import { useLoaderData } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { tabsAtom } from "@/state/atoms";
import { cancelReport } from "@/state/store/reports";
import type { TreeStore } from "@/state/store/tree";
import { saveToFile, type Tab } from "@/utils/tabs";

function ConfirmChangesModal({
  opened,
  onClose,
  onConfirm,
  tab,
  getStore,
}: {
  opened: boolean;
  onClose: () => void;
  onConfirm: () => void;
  tab: Tab;
  getStore: () => TreeStore | undefined;
}) {
  const { t } = useTranslation();
  const setTabs = useSetAtom(tabsAtom);
  const { documentDir } = useLoaderData({ from: "/" });
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  function dismiss() {
    setSaveFailed(false);
    onClose();
  }

  function confirm() {
    onConfirm();
    dismiss();
  }

  async function saveAndConfirm() {
    setSaving(true);
    setSaveFailed(false);
    let saved: boolean;
    try {
      const store = getStore();
      if (!store) {
        setSaveFailed(true);
        return;
      }
      cancelReport(tab.value);
      saved = await saveToFile({
        dir: documentDir,
        setTabs,
        tab,
        store,
        isUserSave: true,
      });
    } catch {
      setSaveFailed(true);
      return;
    } finally {
      setSaving(false);
    }
    if (saved) confirm();
  }

  return (
    <Modal
      withCloseButton={false}
      opened={opened}
      onClose={dismiss}
      closeOnEscape={!saving}
      closeOnClickOutside={!saving}
    >
      <Stack>
        <div>
          <Text fz="lg" fw="bold" mb={10}>
            {t("Tab.UnsavedChanges")}
          </Text>
          <Text>{t("Tab.UnsavedChanges.Prompt")}</Text>
        </div>

        {saveFailed && (
          <Text role="alert" c="red">
            {t("Tab.UnsavedChanges.SaveFailed")}
          </Text>
        )}
        <Group justify="right">
          <Button variant="default" disabled={saving} onClick={confirm}>
            {t("Tab.UnsavedChanges.Discard")}
          </Button>
          <Button loading={saving} onClick={saveAndConfirm}>
            {t("Tab.UnsavedChanges.SaveAndClose")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

export default ConfirmChangesModal;
