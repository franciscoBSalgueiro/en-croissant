import {
  ActionIcon,
  Box,
  Button,
  Checkbox,
  Divider,
  Group,
  NumberInput,
  Paper,
  ScrollArea,
  Stack,
  Text,
} from "@mantine/core";
import { IconArrowsExchange } from "@tabler/icons-react";
import { open } from "@tauri-apps/plugin-dialog";
import { useAtom } from "jotai";
import { useTranslation } from "react-i18next";
import {
  gameInputColorAtom,
  gameOpeningBookEnabledAtom,
  gameOpeningBookMaxPlyAtom,
  gameOpeningBookPathAtom,
  gamePlayer1SettingsAtom,
  gamePlayer2SettingsAtom,
  gameSameTimeControlAtom,
} from "@/state/atoms";
import FileInput from "../common/FileInput";
import { OpponentForm } from "./OpponentForm";

const nextColor = { white: "black", black: "random", random: "white" } as const;
const colorLabels = {
  white: ["White", "Black"],
  black: ["Black", "White"],
  random: ["Random", "Random"],
} as const;

function ColorSelector() {
  const [color, setColor] = useAtom(gameInputColorAtom);
  return (
    <Group>
      <Text flex={1} ta="center" fz="lg" fw="bold">
        {colorLabels[color][0]}
      </Text>
      <ActionIcon onClick={() => setColor((previous) => nextColor[previous])}>
        <IconArrowsExchange />
      </ActionIcon>
      <Text flex={1} ta="center" fz="lg" fw="bold">
        {colorLabels[color][1]}
      </Text>
    </Group>
  );
}

function OpeningBookSettings() {
  const { t } = useTranslation();
  const [path, setPath] = useAtom(gameOpeningBookPathAtom);
  const [enabled, setEnabled] = useAtom(gameOpeningBookEnabledAtom);
  const [maxPly, setMaxPly] = useAtom(gameOpeningBookMaxPlyAtom);

  async function selectBook() {
    const selected = await open({
      multiple: false,
      filters: [{ name: "Opening Book", extensions: ["pgn", "epd", "bin", "zip"] }],
    });
    if (typeof selected === "string") setPath(selected);
  }

  function updateMaxPly(value: number | string) {
    if (typeof value === "number" && Number.isFinite(value)) {
      setMaxPly(Math.max(1, Math.trunc(value)));
    }
  }

  return (
    <>
      <Checkbox
        label={t("Board.Opponent.EnableOpeningBook")}
        checked={enabled}
        onChange={(e) => setEnabled(e.currentTarget.checked)}
      />
      {enabled && (
        <>
          <FileInput
            label="Opening book (.pgn/.epd/.bin/.zip)"
            description={t("Import.PGN.ClickToSelect")}
            filename={path}
            onClick={selectBook}
          />
          {path?.includes(".bin") && (
            <NumberInput
              label="Polyglot max plies"
              description="Maximum number of plies from the starting position that the opening book will be used for."
              min={1}
              value={maxPly}
              onChange={updateMaxPly}
            />
          )}
        </>
      )}
    </>
  );
}

export default function GameSetupPanel({
  startGame,
  invalidPosition,
}: {
  startGame: () => void;
  invalidPosition: boolean;
}) {
  const { t } = useTranslation();
  const [first, setFirst] = useAtom(gamePlayer1SettingsAtom);
  const [second, setSecond] = useAtom(gamePlayer2SettingsAtom);
  const [sameTimeControl, setSameTimeControl] = useAtom(gameSameTimeControlAtom);

  function useSameTimeControl(checked: boolean) {
    setSameTimeControl(checked);
    if (checked) {
      setSecond((prev) => ({
        ...prev,
        timeControl: first.timeControl,
        timeUnit: first.timeUnit,
        incrementUnit: first.incrementUnit,
      }));
    }
  }

  return (
    <Stack h="100%" gap={0}>
      <ScrollArea style={{ flex: 1 }} offsetScrollbars>
        <Stack>
          <ColorSelector />
          <Box flex={1}>
            <Group style={{ alignItems: "start" }}>
              <OpponentForm
                sameTimeControl={sameTimeControl}
                opponent={first}
                setOpponent={setFirst}
                setOtherOpponent={setSecond}
              />
              <Divider orientation="vertical" />
              <OpponentForm
                sameTimeControl={sameTimeControl}
                opponent={second}
                setOpponent={setSecond}
                setOtherOpponent={setFirst}
              />
            </Group>
          </Box>
          <Paper withBorder p="sm">
            <Stack>
              <Checkbox
                label={t("Board.Opponent.SameTimeControl")}
                checked={sameTimeControl}
                onChange={(e) => useSameTimeControl(e.currentTarget.checked)}
              />
              <Divider variant="dashed" />
              <OpeningBookSettings />
            </Stack>
          </Paper>
        </Stack>
      </ScrollArea>
      <Divider pb="sm" />
      <Button onClick={startGame} fullWidth variant="light" disabled={invalidPosition}>
        {t("Board.Opponent.StartGame")}
      </Button>
    </Stack>
  );
}
