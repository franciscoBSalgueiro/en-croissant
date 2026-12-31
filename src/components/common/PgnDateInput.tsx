import { DateInput } from "@mantine/dates";
import dayjs from "dayjs";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatPgnDate, isCompletePgnDate, normalizePgnDate } from "@/utils/chess";

const DATE_PLACEHOLDER = "????.??.??";

function isUnknownPgnDate(value?: string | null): boolean {
  const normalized = normalizePgnDate(value);
  return !normalized || /^\?{4}\.\?{2}\.\?{2}$/.test(normalized);
}

export default function PgnDateInput({
  value,
  onChange,
  disabled = false,
  className,
}: {
  value?: string | null;
  onChange?: (value: string | undefined) => void;
  disabled?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");
  const [syncedValue, setSyncedValue] = useState(value);

  // Sync external game switches without resetting the field while the user types.
  if (!editing && value !== syncedValue) {
    setSyncedValue(value);
    setDraft(value ?? "");
  }

  const compactDate = formatPgnDate(value);

  if (disabled) {
    return compactDate ? <span>{compactDate}</span> : null;
  }

  // Complete and entirely unknown dates keep the familiar calendar picker.
  if (isCompletePgnDate(value) || isUnknownPgnDate(value)) {
    const parsedDate = isCompletePgnDate(value) ? dayjs(value, "YYYY.MM.DD", true).toDate() : null;

    return (
      <DateInput
        w="6rem"
        size="xs"
        variant="unstyled"
        valueFormat="YYYY.MM.DD"
        placeholder={DATE_PLACEHOLDER}
        value={parsedDate}
        allowDeselect
        onChange={(next) => onChange?.(next ? dayjs(next).format("YYYY.MM.DD") : undefined)}
      />
    );
  }

  return (
    <input
      className={className}
      style={{ width: "7rem" }}
      size={10}
      spellCheck={false}
      aria-label={t("Common.Date")}
      placeholder={DATE_PLACEHOLDER}
      value={editing ? draft : compactDate}
      onFocus={() => {
        setDraft(value ?? "");
        setEditing(true);
      }}
      onChange={(event) => {
        const next = event.currentTarget.value;
        setDraft(next);
        // Keep the store current while typing so Ctrl+S saves the visible draft.
        onChange?.(next || undefined);
      }}
      onBlur={() => {
        const normalized = normalizePgnDate(draft);
        setDraft(normalized ?? "");
        onChange?.(normalized);
        setEditing(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
}
