import {
  ActionIcon,
  Card,
  Group,
  ScrollArea,
  Select,
  Stack,
  Switch,
  Table,
  Tabs,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { useHotkeys } from "@mantine/hooks";
import {
  IconBook,
  IconBrush,
  IconChess,
  IconFlag,
  IconFolder,
  IconKeyboard,
  IconMouse,
  IconReload,
  IconSearch,
  IconShield,
  IconVolume,
} from "@tabler/icons-react";
import { useLoaderData } from "@tanstack/react-router";
import { open } from "@tauri-apps/plugin-dialog";
import { useAtom } from "jotai";
import { RESET } from "jotai/utils";
import posthog from "posthog-js";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  autoPromoteAtom,
  autoSaveAtom,
  defaultPanelTabAtom,
  enableBoardScrollAtom,
  eraseDrawablesOnClickAtom,
  forcedEnPassantAtom,
  materialDisplayAtom,
  moveHighlightAtom,
  moveInputAtom,
  moveMethodAtom,
  moveNotationTypeAtom,
  nativeBarAtom,
  pieceAnimationAtom,
  practiceAutoDifficultyAtom,
  previewBoardOnHoverAtom,
  flipBoardAfterMoveAtom,
  showArrowsAtom,
  showConsecutiveArrowsAtom,
  showCoordinatesAtom,
  showDestsAtom,
  showVariationArrowsAtom,
  snapArrowsAtom,
  spellCheckAtom,
  storedDatabasesDirAtom,
  storedDocumentDirAtom,
  storedEnginesDirAtom,
  storedPuzzlesDirAtom,
  telemetryEnabledAtom,
} from "@/state/atoms";
import { keyMapAtom } from "@/state/keybinds";
import FileInput from "../common/FileInput";
import BoardSelect from "./BoardSelect";
import ColorControl from "./ColorControl";
import DimensionToggle from "./DimensionToggle";
import FontSizeSlider from "./FontSizeSlider";
import KeybindInput from "./KeybindInput";
import PiecesSelect from "./PiecesSelect";
import RepertoireMinGamesSetting from "./RepertoireMinGamesSetting";
import classes from "./SettingsPage.module.css";
import SettingsSwitch from "./SettingsSwitch";
import SoundSelect from "./SoundSelect";
import ThemeButton from "./ThemeButton";
import VolumeSlider from "./VolumeSlider";

type SettingCategory =
  | "board"
  | "inputs"
  | "anarchy"
  | "appearance"
  | "sound"
  | "keybinds"
  | "directories"
  | "repertoire"
  | "privacy";

interface SettingItem {
  id: string;
  category: SettingCategory;
  title: string;
  description: string;
  keywords?: string[];
  render: () => React.ReactNode;
}

const CATEGORY_LABELS: Record<SettingCategory, string> = {
  board: "Settings.Board",
  inputs: "Settings.Inputs",
  anarchy: "Settings.Anarchy",
  appearance: "Settings.Appearance",
  sound: "Settings.Sound",
  keybinds: "Settings.Keybinds",
  directories: "Settings.Directories",
  repertoire: "Settings.Repertoire",
  privacy: "Settings.Privacy",
};

const CATEGORY_IDS: SettingCategory[] = [
  "board",
  "inputs",
  "anarchy",
  "appearance",
  "sound",
  "keybinds",
  "directories",
  "repertoire",
  "privacy",
];

const CATEGORY_ICONS: Record<SettingCategory, React.ReactNode> = {
  board: <IconChess size="1rem" />,
  inputs: <IconMouse size="1rem" />,
  anarchy: <IconFlag size="1rem" />,
  appearance: <IconBrush size="1rem" />,
  sound: <IconVolume size="1rem" />,
  keybinds: <IconKeyboard size="1rem" />,
  directories: <IconFolder size="1rem" />,
  repertoire: <IconBook size="1rem" />,
  privacy: <IconShield size="1rem" />,
};

function useCategoryInfo(): Record<
  SettingCategory,
  { title: string; description: string; icon: React.ReactNode }
> {
  const { t } = useTranslation();
  return useMemo(() => {
    const info = {} as Record<
      SettingCategory,
      { title: string; description: string; icon: React.ReactNode }
    >;
    for (const id of CATEGORY_IDS) {
      info[id] = {
        title: t(CATEGORY_LABELS[id]),
        description: t(`${CATEGORY_LABELS[id]}.Desc`),
        icon: CATEGORY_ICONS[id],
      };
    }
    return info;
  }, [t]);
}

function filterSettings(
  settings: SettingItem[],
  searchQuery: string,
  categoryInfo: Record<SettingCategory, { title: string }>,
): SettingItem[] | null {
  if (!searchQuery.trim()) return null;
  const query = searchQuery.toLowerCase();
  return settings.filter(
    (setting) =>
      setting.title.toLowerCase().includes(query) ||
      setting.description.toLowerCase().includes(query) ||
      categoryInfo[setting.category].title.toLowerCase().includes(query) ||
      setting.id.toLowerCase().includes(query) ||
      setting.keywords?.some((kw) => kw.toLowerCase().includes(query)),
  );
}

function selectSetting(opts: {
  id: string;
  category: SettingCategory;
  title: string;
  description: string;
  keywords: string[];
  data: { label: string; value: string }[];
  value: string;
  onChange: (val: string | null) => void;
}): SettingItem {
  return {
    id: opts.id,
    category: opts.category,
    title: opts.title,
    description: opts.description,
    keywords: opts.keywords,
    render: () => (
      <Select
        data={opts.data}
        allowDeselect={false}
        value={opts.value}
        onChange={(val) => opts.onChange(val)}
      />
    ),
  };
}

function directorySetting(opts: {
  id: string;
  title: string;
  description: string;
  keywords: string[];
  directory: string;
  setDirectory: (dir: string) => void;
}): SettingItem {
  return {
    id: opts.id,
    category: "directories",
    title: opts.title,
    description: opts.description,
    keywords: opts.keywords,
    render: () => (
      <FileInput
        onClick={async () => {
          const selected = await open({
            multiple: false,
            directory: true,
          });
          if (!selected || typeof selected !== "string") return;
          opts.setDirectory(selected);
        }}
        filename={opts.directory || null}
      />
    ),
  };
}

function getTitleBarSetting(
  t: ReturnType<typeof useTranslation>["t"],
  isNative: boolean,
  setIsNative: (value: boolean) => void,
): SettingItem | null {
  if (import.meta.env.VITE_PLATFORM !== "win32" && import.meta.env.VITE_PLATFORM !== "linux") {
    return null;
  }
  return {
    id: "title-bar",
    category: "appearance",
    title: t("Settings.Appearance.TitleBar"),
    description: t("Settings.Appearance.TitleBar.Desc"),
    keywords: ["title", "bar", "native", "custom"],
    render: () => (
      <Select
        allowDeselect={false}
        data={[
          { value: "Native", label: t("Settings.Appearance.TitleBar.Native") },
          { value: "Custom", label: t("Settings.Appearance.TitleBar.Custom") },
        ]}
        value={isNative ? "Native" : "Custom"}
        onChange={(val) => setIsNative(val === "Native")}
      />
    ),
  };
}

function renderCategorySettings(settings: SettingItem[], category: SettingCategory) {
  return settings
    .filter((s) => s.category === category)
    .map((setting) => (
      <SettingRow key={setting.id} title={setting.title} description={setting.description}>
        {setting.render()}
      </SettingRow>
    ));
}

function SettingRow({
  title,
  description,
  children,
  highlight,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  highlight?: boolean;
}) {
  return (
    <Group
      justify="space-between"
      wrap="nowrap"
      gap="xl"
      className={classes.item}
      style={highlight ? { backgroundColor: "var(--mantine-color-yellow-light)" } : undefined}
    >
      <div>
        <Text>{title}</Text>
        <Text size="xs" c="dimmed">
          {description}
        </Text>
      </div>
      {children}
    </Group>
  );
}

function TelemetrySwitch() {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useAtom(telemetryEnabledAtom);
  return (
    <Switch
      onLabel={t("Common.On")}
      offLabel={t("Common.Off")}
      size="lg"
      checked={enabled}
      onChange={(event) => {
        const newValue = event.currentTarget.checked;
        setEnabled(newValue);
        if (newValue) {
          posthog.opt_in_capturing();
        } else {
          posthog.opt_out_capturing();
        }
      }}
      styles={{
        track: { cursor: "pointer" },
      }}
    />
  );
}

function SearchBox({
  searchQuery,
  onSearch,
  inputRef,
}: {
  searchQuery: string;
  onSearch: (value: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const { t } = useTranslation();
  return (
    <Group px="md" pt="md" pb="sm">
      <TextInput
        ref={inputRef}
        placeholder={t("Common.Search")}
        leftSection={<IconSearch size="1rem" />}
        value={searchQuery}
        onChange={(e) => onSearch(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "f" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
          }
          if (e.key === "Escape") {
            onSearch("");
            inputRef.current?.blur();
          }
        }}
        style={{ flex: 1, maxWidth: 400 }}
      />
    </Group>
  );
}

function SearchResults({
  filteredSettings,
  searchQuery,
  categoryInfo,
}: {
  filteredSettings: SettingItem[];
  searchQuery: string;
  categoryInfo: Record<
    SettingCategory,
    { title: string; description: string; icon: React.ReactNode }
  >;
}) {
  if (filteredSettings.length === 0) {
    return (
      <Card withBorder p="lg" className={classes.card} w="100%">
        <Text c="dimmed" ta="center">
          No settings found for "{searchQuery}"
        </Text>
      </Card>
    );
  }

  // Group filtered settings by category
  const groupedSettings = filteredSettings.reduce(
    (acc, setting) => {
      if (!acc[setting.category]) {
        acc[setting.category] = [];
      }
      acc[setting.category].push(setting);
      return acc;
    },
    {} as Record<SettingCategory, SettingItem[]>,
  );

  return (
    <Card withBorder p="lg" className={classes.card} w="100%">
      {Object.entries(groupedSettings).map(([category, categorySettings]) => (
        <div key={category}>
          <Group gap="xs" mt="md" mb="xs">
            {categoryInfo[category as SettingCategory].icon}
            <Text fw={500} size="sm" c="dimmed">
              {categoryInfo[category as SettingCategory].title}
            </Text>
          </Group>
          {categorySettings.map((setting) => (
            <SettingRow key={setting.id} title={setting.title} description={setting.description}>
              {setting.render()}
            </SettingRow>
          ))}
        </div>
      ))}
    </Card>
  );
}

function CategoryPanel({
  category,
  children,
}: {
  category: SettingCategory;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const label = CATEGORY_LABELS[category];
  return (
    <Tabs.Panel value={category}>
      <Text size="lg" fw={500} className={classes.title}>
        {t(label)}
      </Text>
      <Text size="xs" c="dimmed" mt={3} mb="lg">
        {t(`${label}.Desc`)}
      </Text>
      {children}
    </Tabs.Panel>
  );
}

function KeybindsPanel() {
  const { t } = useTranslation();
  const [keyMap, setKeyMap] = useAtom(keyMapAtom);
  return (
    <Tabs.Panel value="keybinds">
      <Group>
        <Text size="lg" fw={500} className={classes.title}>
          {t("Settings.Keybinds")}
        </Text>
        <Tooltip label={t("Common.Reset")}>
          <ActionIcon onClick={() => setKeyMap(RESET)}>
            <IconReload size="1rem" />
          </ActionIcon>
        </Tooltip>
      </Group>
      <Text size="xs" c="dimmed" mt={3} mb="lg">
        {t("Settings.Keybinds.Desc")}
      </Text>
      <Table>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t("Common.Description")}</Table.Th>
            <Table.Th>{t("Settings.Key")}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {Object.entries(keyMap).map(([action, keybind]) => {
            return (
              <Table.Tr key={action}>
                <Table.Td>
                  {t(`Settings.Keybinds.Actions.${action}`, {
                    defaultValue: keybind.name,
                  })}
                </Table.Td>
                <Table.Td>
                  <KeybindInput action={action} keybind={keybind} />
                </Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
    </Tabs.Panel>
  );
}

function SettingsTabs({
  settings,
  categoryInfo,
  version,
}: {
  settings: SettingItem[];
  categoryInfo: Record<
    SettingCategory,
    { title: string; description: string; icon: React.ReactNode }
  >;
  version: string;
}) {
  const { t } = useTranslation();
  return (
    <Tabs
      defaultValue="board"
      orientation="vertical"
      flex={1}
      style={{ overflow: "hidden" }}
      styles={{
        tabLabel: {
          textAlign: "left",
        },
      }}
    >
      <Tabs.List h="100%">
        {CATEGORY_IDS.map((category) => (
          <Tabs.Tab key={category} value={category} leftSection={categoryInfo[category].icon}>
            {t(CATEGORY_LABELS[category])}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      <Stack flex={1} px="md">
        <ScrollArea>
          <Card withBorder p="lg" className={classes.card} w="100%">
            {CATEGORY_IDS.map((category) =>
              category === "keybinds" ? (
                <KeybindsPanel key={category} />
              ) : (
                <CategoryPanel key={category} category={category}>
                  {renderCategorySettings(settings, category)}
                </CategoryPanel>
              ),
            )}
          </Card>
        </ScrollArea>
        <Text size="xs" c="dimmed" ta="right">
          En Croissant v{version}
        </Text>
      </Stack>
    </Tabs>
  );
}

function useBoardMoveSettings(): SettingItem[] {
  const { t } = useTranslation();
  const [moveMethod, setMoveMethod] = useAtom(moveMethodAtom);
  const [pieceAnimation, setPieceAnimation] = useAtom(pieceAnimationAtom);
  const [moveNotationType, setMoveNotationType] = useAtom(moveNotationTypeAtom);

  return useMemo(
    () => [
      {
        id: "piece-dest",
        category: "board",
        title: t("Settings.PieceDest"),
        description: t("Settings.PieceDest.Desc"),
        keywords: ["destination", "moves", "highlight"],
        render: () => <SettingsSwitch atom={showDestsAtom} />,
      },
      {
        id: "move-highlight",
        category: "board",
        title: t("Settings.MoveHighlight"),
        description: t("Settings.MoveHighlight.Desc"),
        keywords: ["highlight", "last move"],
        render: () => <SettingsSwitch atom={moveHighlightAtom} />,
      },
      {
        id: "arrows",
        category: "board",
        title: t("Settings.Arrows"),
        description: t("Settings.Arrows.Desc"),
        keywords: ["arrows", "analysis"],
        render: () => <SettingsSwitch atom={showArrowsAtom} />,
      },
      {
        id: "variation-arrows",
        category: "board",
        title: t("Settings.VariationArrows"),
        description: t("Settings.VariationArrows.Desc"),
        keywords: ["arrows", "variations", "alternative"],
        render: () => <SettingsSwitch atom={showVariationArrowsAtom} />,
      },
      selectSetting({
        id: "move-notation",
        category: "board",
        title: t("Settings.MoveNotation"),
        description: t("Settings.MoveNotation.Desc"),
        keywords: ["notation", "letters", "symbols", "pieces"],
        data: [
          { label: t("Settings.MoveNotation.Letters"), value: "letters" },
          { label: t("Settings.MoveNotation.Symbols"), value: "symbols" },
          { label: "LAN (Large Algebraic Notation)", value: "lan" },
        ],
        value: moveNotationType,
        onChange: (val) => setMoveNotationType(val as "letters" | "symbols" | "lan"),
      }),
      selectSetting({
        id: "move-method",
        category: "board",
        title: t("Settings.MoveMethod"),
        description: t("Settings.MoveMethod.Desc"),
        keywords: ["drag", "click", "move", "pieces"],
        data: [
          { label: t("Settings.MoveMethod.Drag"), value: "drag" },
          { label: t("Settings.MoveMethod.Click"), value: "select" },
          { label: t("Settings.MoveMethod.Both"), value: "both" },
        ],
        value: moveMethod,
        onChange: (val) => setMoveMethod(val as "drag" | "select" | "both"),
      }),
      selectSetting({
        id: "piece-animation",
        category: "board",
        title: t("Settings.PieceAnimation"),
        description: t("Settings.PieceAnimation.Desc"),
        keywords: ["animation", "speed", "pieces", "move", "fast", "slow"],
        data: [
          { label: t("Settings.PieceAnimation.None"), value: "none" },
          { label: t("Settings.PieceAnimation.Fast"), value: "fast" },
          { label: t("Settings.PieceAnimation.Normal"), value: "normal" },
          { label: t("Settings.PieceAnimation.Slow"), value: "slow" },
        ],
        value: pieceAnimation,
        onChange: (val) => setPieceAnimation(val as "none" | "fast" | "normal" | "slow"),
      }),
      {
        id: "snap-arrows",
        category: "board",
        title: t("Settings.SnapArrows"),
        description: t("Settings.SnapArrows.Desc"),
        keywords: ["arrows", "snap"],
        render: () => <SettingsSwitch atom={snapArrowsAtom} />,
      },
      {
        id: "consecutive-arrows",
        category: "board",
        title: t("Settings.ConsecutiveArrows"),
        description: t("Settings.ConsecutiveArrows.Desc"),
        keywords: ["arrows", "consecutive"],
        render: () => <SettingsSwitch atom={showConsecutiveArrowsAtom} />,
      },
      {
        id: "erase-drawables",
        category: "board",
        title: t("Settings.EraseDrawablesOnClick"),
        description: t("Settings.EraseDrawablesOnClick.Desc"),
        keywords: ["erase", "drawables", "click", "arrows"],
        render: () => <SettingsSwitch atom={eraseDrawablesOnClickAtom} />,
      },
      {
        id: "auto-promote",
        category: "board",
        title: t("Settings.AutoPromotion"),
        description: t("Settings.AutoPromotion.Desc"),
        keywords: ["promote", "queen", "pawn"],
        render: () => <SettingsSwitch atom={autoPromoteAtom} />,
      },
    ],
    [
      t,
      moveMethod,
      setMoveMethod,
      pieceAnimation,
      setPieceAnimation,
      moveNotationType,
      setMoveNotationType,
    ],
  );
}

function useBoardDisplaySettings(): SettingItem[] {
  const { t } = useTranslation();
  const [showCoordinates, setShowCoordinates] = useAtom(showCoordinatesAtom);
  const [materialDisplay, setMaterialDisplay] = useAtom(materialDisplayAtom);
  const [defaultPanelTab, setDefaultPanelTab] = useAtom(defaultPanelTabAtom);
  return useMemo(
    () => [
      selectSetting({
        id: "coordinates",
        category: "board",
        title: t("Settings.Coordinates"),
        description: t("Settings.Coordinates.Desc"),
        keywords: ["coordinates", "a-h", "1-8"],
        data: [
          { label: t("Settings.Coordinates.None"), value: "no" },
          { label: t("Settings.Coordinates.Edge"), value: "edge" },
          { label: t("Settings.Coordinates.All"), value: "all" },
        ],
        value: showCoordinates,
        onChange: (val) => setShowCoordinates(val as "no" | "edge" | "all"),
      }),
      {
        id: "auto-save",
        category: "board",
        title: t("Settings.AutoSave"),
        description: t("Settings.AutoSave.Desc"),
        keywords: ["save", "auto"],
        render: () => <SettingsSwitch atom={autoSaveAtom} />,
      },
      {
        id: "preview-board",
        category: "board",
        title: t("Settings.PreviewBoard"),
        description: t("Settings.PreviewBoard.Desc"),
        keywords: ["preview", "hover"],
        render: () => <SettingsSwitch atom={previewBoardOnHoverAtom} />,
      },
      {
        id: "flip-board-after-move",
        category: "board",
        title: t("Settings.FlipBoardAfterMove"),
        description: t("Settings.FlipBoardAfterMove.Desc"),
        keywords: ["flip", "board", "move"],
        render: () => <SettingsSwitch atom={flipBoardAfterMoveAtom} />,
      },
      {
        id: "scroll-moves",
        category: "board",
        title: t("Settings.ScrollThroughMoves"),
        description: t("Settings.ScrollThroughMoves.Desc"),
        keywords: ["scroll", "moves", "wheel"],
        render: () => <SettingsSwitch atom={enableBoardScrollAtom} />,
      },
      selectSetting({
        id: "material-display",
        category: "board",
        title: t("Settings.MaterialDisplay"),
        description: t("Settings.MaterialDisplay.Desc"),
        keywords: ["material", "captured", "pieces", "difference"],
        data: [
          { label: t("Settings.MaterialDisplay.Diff"), value: "diff" },
          { label: t("Settings.MaterialDisplay.All"), value: "all" },
          { label: t("Settings.MaterialDisplay.None"), value: "none" },
        ],
        value: materialDisplay,
        onChange: (val) => setMaterialDisplay(val as "diff" | "all" | "none"),
      }),
      selectSetting({
        id: "default-panel-tab",
        category: "board",
        title: t("Settings.DefaultPanelTab"),
        description: t("Settings.DefaultPanelTab.Desc"),
        keywords: ["default", "panel", "tab", "open", "analysis", "database", "annotate", "info"],
        data: [
          { label: t("Board.Tabs.Analysis"), value: "analysis" },
          { label: t("Board.Tabs.Database"), value: "database" },
          { label: t("Board.Tabs.Annotate"), value: "annotate" },
          { label: t("Board.Tabs.Info"), value: "info" },
        ],
        value: defaultPanelTab,
        onChange: (val) => setDefaultPanelTab(val as "analysis" | "database" | "annotate" | "info"),
      }),
    ],
    [
      t,
      showCoordinates,
      setShowCoordinates,
      materialDisplay,
      setMaterialDisplay,
      defaultPanelTab,
      setDefaultPanelTab,
    ],
  );
}

function useInputSettings(): SettingItem[] {
  const { t } = useTranslation();
  return useMemo(
    () => [
      {
        id: "text-input",
        category: "inputs",
        title: t("Settings.Inputs.TextInput"),
        description: t("Settings.Inputs.TextInput.Desc"),
        keywords: ["text", "input", "type"],
        render: () => <SettingsSwitch atom={moveInputAtom} />,
      },
      {
        id: "spell-check",
        category: "inputs",
        title: t("Settings.Inputs.SpellCheck"),
        description: t("Settings.Inputs.SpellCheck.Desc"),
        keywords: ["spell", "check", "grammar"],
        render: () => <SettingsSwitch atom={spellCheckAtom} />,
      },
      // Anarchy settings
      {
        id: "forced-en-passant",
        category: "anarchy",
        title: t("Settings.Anarchy.ForcedEnCroissant"),
        description: t("Settings.Anarchy.ForcedEnCroissant.Desc"),
        keywords: ["en passant", "forced", "croissant"],
        render: () => <SettingsSwitch atom={forcedEnPassantAtom} />,
      },
    ],
    [t],
  );
}

function useAppearanceSettings(): SettingItem[] {
  const { t, i18n } = useTranslation();
  const [isNative, setIsNative] = useAtom(nativeBarAtom);
  return useMemo(() => {
    const titleBarSetting = getTitleBarSetting(t, isNative, setIsNative);
    return [
      {
        id: "theme",
        category: "appearance",
        title: t("Settings.Appearance.Theme"),
        description: t("Settings.Appearance.Theme.Desc"),
        keywords: ["theme", "dark", "light", "color"],
        render: () => <ThemeButton />,
      },
      {
        id: "language",
        category: "appearance",
        title: t("Settings.Appearance.Language"),
        description: t("Settings.Appearance.Language.Desc"),
        keywords: ["language", "locale", "translation"],
        render: () => (
          <Select
            allowDeselect={false}
            data={[
              { value: "be_BY", label: "Belarusian" },
              { value: "zh_CN", label: "Chinese (Simplified)" },
              { value: "zh_TW", label: "Chinese (Traditional)" },
              { value: "en_GB", label: "English (UK)" },
              { value: "en_US", label: "English (US)" },
              { value: "fr_FR", label: "Français" },
              { value: "pl_PL", label: "Polish" },
              { value: "nb_NO", label: "Norsk bokmål" },
              { value: "pt_PT", label: "Portuguese" },
              { value: "ru_RU", label: "Russian" },
              { value: "es_ES", label: "Spanish" },
              { value: "it_IT", label: "Italian" },
              { value: "uk_UA", label: "Ukrainian" },
              { value: "tr_TR", label: "Türkçe" },
              { value: "ko_KR", label: "한국어" },
              { value: "de_DE", label: "Deutsch" },
            ]}
            value={i18n.language.replace("-", "_")}
            onChange={(val) => {
              i18n.changeLanguage(val?.replace("_", "-") || "en-US");
            }}
          />
        ),
      },
      ...(titleBarSetting ? [titleBarSetting] : []),
      {
        id: "font-size",
        category: "appearance",
        title: t("Settings.Appearance.FontSize"),
        description: t("Settings.Appearance.FontSize.Desc"),
        keywords: ["font", "size", "text"],
        render: () => <FontSizeSlider />,
      },
      {
        id: "piece-set",
        category: "appearance",
        title: t("Settings.Appearance.PieceSet"),
        description: t("Settings.Appearance.PieceSet.Desc"),
        keywords: ["piece", "set", "style"],
        render: () => <PiecesSelect />,
      },
      {
        id: "board-image",
        category: "appearance",
        title: t("Settings.Appearance.BoardImage"),
        description: t("Settings.Appearance.BoardImage.Desc"),
        keywords: ["board", "image", "texture"],
        render: () => <BoardSelect />,
      },
      {
        id: "3d-mode",
        category: "appearance",
        title: t("Settings.Appearance.3DMode"),
        description: t("Settings.Appearance.3DMode.Desc"),
        keywords: ["3d", "3d mode", "dimension"],
        render: () => <DimensionToggle />,
      },
      {
        id: "accent-color",
        category: "appearance",
        title: t("Settings.Appearance.AccentColor"),
        description: t("Settings.Appearance.AccentColor.Desc"),
        keywords: ["accent", "color", "primary"],
        render: () => (
          <div style={{ width: 200 }}>
            <ColorControl />
          </div>
        ),
      },
    ];
  }, [t, i18n, isNative, setIsNative]);
}

function useRepertoireAndSoundSettings(): SettingItem[] {
  const { t } = useTranslation();
  const [practiceAutoDifficulty, setPracticeAutoDifficulty] = useAtom(practiceAutoDifficultyAtom);
  return useMemo(
    () => [
      {
        id: "repertoire-depth",
        category: "repertoire",
        title: t("Settings.Repertoire.Depth"),
        description: t("Settings.Repertoire.Depth.Desc"),
        keywords: ["repertoire", "depth", "games", "min"],
        render: () => <RepertoireMinGamesSetting />,
      },
      selectSetting({
        id: "repertoire-auto-difficulty",
        category: "repertoire",
        title: t("Settings.Repertoire.AutoDifficulty"),
        description: t("Settings.Repertoire.AutoDifficulty.Desc"),
        keywords: ["repertoire", "auto", "difficulty", "select", "anki"],
        data: [
          { label: t("Settings.Repertoire.AutoDifficulty.None"), value: "none" },
          { label: t("Board.Practice.Again"), value: "1" },
          { label: t("Board.Practice.Hard"), value: "2" },
          { label: t("Board.Practice.Good"), value: "3" },
          { label: t("Board.Practice.Easy"), value: "4" },
        ],
        value: practiceAutoDifficulty,
        onChange: (val) => setPracticeAutoDifficulty(val as "none" | "1" | "2" | "3" | "4"),
      }),
      // Sound settings
      {
        id: "volume",
        category: "sound",
        title: t("Settings.Sound.Volume"),
        description: t("Settings.Sound.Volume.Desc"),
        keywords: ["volume", "audio", "loud"],
        render: () => <VolumeSlider />,
      },
      {
        id: "sound-collection",
        category: "sound",
        title: t("Settings.Sound.Collection"),
        description: t("Settings.Sound.Collection.Desc"),
        keywords: ["sound", "collection", "audio", "effects"],
        render: () => <SoundSelect />,
      },
    ],
    [t, practiceAutoDifficulty, setPracticeAutoDifficulty],
  );
}

function useDirectorySettings(): SettingItem[] {
  const { t } = useTranslation();
  const { dirs } = useLoaderData({ from: "/settings" });
  const [filesDirectory, setFilesDirectory] = useAtom(storedDocumentDirAtom);
  const [databasesDirectory, setDatabasesDirectory] = useAtom(storedDatabasesDirAtom);
  const [enginesDirectory, setEnginesDirectory] = useAtom(storedEnginesDirAtom);
  const [puzzlesDirectory, setPuzzlesDirectory] = useAtom(storedPuzzlesDirAtom);
  const filesDir = filesDirectory || dirs.documentDir;
  const databasesDir = databasesDirectory || dirs.databasesDir;
  const enginesDir = enginesDirectory || dirs.enginesDir;
  const puzzlesDir = puzzlesDirectory || dirs.puzzlesDir;
  return useMemo(
    () => [
      directorySetting({
        id: "files-directory",
        title: t("Settings.Directories.Files"),
        description: t("Settings.Directories.Files.Desc"),
        keywords: ["files", "directory", "folder", "path"],
        directory: filesDir,
        setDirectory: setFilesDirectory,
      }),
      directorySetting({
        id: "databases-directory",
        title: t("Settings.Directories.Databases"),
        description: t("Settings.Directories.Databases.Desc"),
        keywords: ["databases", "directory", "folder", "path"],
        directory: databasesDir,
        setDirectory: setDatabasesDirectory,
      }),
      directorySetting({
        id: "engines-directory",
        title: t("Settings.Directories.Engines"),
        description: t("Settings.Directories.Engines.Desc"),
        keywords: ["engines", "directory", "folder", "path"],
        directory: enginesDir,
        setDirectory: setEnginesDirectory,
      }),
      directorySetting({
        id: "puzzles-directory",
        title: t("Settings.Directories.Puzzles"),
        description: t("Settings.Directories.Puzzles.Desc"),
        keywords: ["puzzles", "directory", "folder", "path"],
        directory: puzzlesDir,
        setDirectory: setPuzzlesDirectory,
      }),
    ],
    [
      t,
      filesDir,
      databasesDir,
      enginesDir,
      puzzlesDir,
      setFilesDirectory,
      setDatabasesDirectory,
      setEnginesDirectory,
      setPuzzlesDirectory,
    ],
  );
}

function useSettings(): { settings: SettingItem[]; version: string } {
  const { t } = useTranslation();
  const { version } = useLoaderData({ from: "/settings" });
  const moves = useBoardMoveSettings();
  const display = useBoardDisplaySettings();
  const inputs = useInputSettings();
  const appearance = useAppearanceSettings();
  const repertoireAndSound = useRepertoireAndSoundSettings();
  const directories = useDirectorySettings();
  const settings = useMemo<SettingItem[]>(
    () => [
      ...moves,
      ...display,
      ...inputs,
      ...appearance,
      ...repertoireAndSound,
      ...directories,
      {
        id: "telemetry",
        category: "privacy",
        title: t("Settings.Privacy.Telemetry"),
        description: t("Settings.Privacy.Telemetry.Desc"),
        keywords: ["telemetry", "privacy", "analytics", "tracking"],
        render: () => <TelemetrySwitch />,
      },
    ],
    [t, moves, display, inputs, appearance, repertoireAndSound, directories],
  );

  return { settings, version };
}

export default function Page() {
  const [searchQuery, setSearchQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const { settings, version } = useSettings();
  const categoryInfo = useCategoryInfo();
  const filteredSettings = useMemo(
    () => filterSettings(settings, searchQuery, categoryInfo),
    [settings, searchQuery, categoryInfo],
  );
  useHotkeys([["mod+f", () => searchInputRef.current?.focus()]]);

  return (
    <Stack h="100%" gap={0}>
      <SearchBox searchQuery={searchQuery} onSearch={setSearchQuery} inputRef={searchInputRef} />
      {filteredSettings ? (
        <ScrollArea flex={1} px="md">
          <SearchResults
            filteredSettings={filteredSettings}
            searchQuery={searchQuery}
            categoryInfo={categoryInfo}
          />
          <Text size="xs" c="dimmed" ta="right" py="md">
            En Croissant v{version}
          </Text>
        </ScrollArea>
      ) : (
        <SettingsTabs settings={settings} categoryInfo={categoryInfo} version={version} />
      )}
    </Stack>
  );
}
