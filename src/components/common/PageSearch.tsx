import { Input } from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";
import { IconSearch } from "@tabler/icons-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";

export default function PageSearch({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  useHotkeys([["mod+f", () => inputRef.current?.focus()]]);

  return (
    <Input
      ref={inputRef}
      size="sm"
      style={{ flexGrow: 1 }}
      leftSection={<IconSearch size="1rem" />}
      rightSection={
        value && (
          <Input.ClearButton
            onClick={() => {
              onChange("");
              inputRef.current?.focus();
            }}
          />
        )
      }
      placeholder={t("Common.Search")}
      aria-label={t("Common.Search")}
      value={value}
      onChange={(e) => onChange(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === "f" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
        }
        if (e.key === "Escape" && !e.nativeEvent.isComposing) {
          onChange("");
          e.currentTarget.blur();
        }
      }}
    />
  );
}
