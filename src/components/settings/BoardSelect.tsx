import {
  Box,
  Combobox,
  Group,
  Input,
  InputBase,
  ScrollArea,
  Text,
  useCombobox,
} from "@mantine/core";
import { convertFileSrc } from "@tauri-apps/api/core";
import { useAtom, useAtomValue } from "jotai";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import type { CustomBoard } from "@/bindings";
import {
  boardImageAtom,
  customAssetsLoadedAtom,
  customBoardsAtom,
  is3dAtom,
} from "@/state/atoms";

const boardImages2d: string[] = [
  "blue.png",
  "blue2.jpg",
  "blue3.jpg",
  "blue4.svg",
  "blue-marble.jpg",
  "canvas2.jpg",
  "wood.jpg",
  "wood2.jpg",
  "wood3.jpg",
  "wood4.jpg",
  "maple.jpg",
  "maple2.jpg",
  "leather.jpg",
  "green.png",
  "brown.png",
  "pink-pyramid.png",
  "marble.jpg",
  "green-plastic.png",
  "grey.jpg",
  "metal.jpg",
  "olive.jpg",
  "newspaper.svg",
  "purple.png",
  "purple-diag.png",
  "ic.png",
  "horsey.jpg",
  "gray.svg",
];

const boardImages3d = [
  "Black-White-Aluminium.png",
  "Brushed-Aluminium.png",
  "China-Blue.png",
  "China-Green.png",
  "China-Grey.png",
  "China-Scarlet.png",
  "China-Yellow.png",
  "Classic-Blue.png",
  "Glass.png",
  "Gold-Silver.png",
  "Green-Glass.png",
  "Jade.png",
  "Light-Wood.png",
  "Marble.png",
  "Power-Coated.png",
  "Purple-Black.png",
  "Rosewood.png",
  "Wax.png",
  "Wood-Glass.png",
  "Woodi.png",
];

function SelectOption({
  label,
  is3d,
  customBoard,
}: {
  label: string;
  is3d: boolean;
  customBoard?: CustomBoard;
}) {
  let imageUrl: string;
  let backgroundSize: string | undefined;
  let displayName: string;

  if (customBoard) {
    imageUrl = convertFileSrc(customBoard.thumbnail_path ?? customBoard.path);
    backgroundSize = "cover";
    displayName = customBoard.name;
  } else {
    let image = label;
    if (!label.endsWith(".svg")) {
      image = label.replace(".", ".thumbnail.");
    }
    const boardPath = is3d ? "/board-3d" : "/board";
    imageUrl = `${boardPath}/${image}`;
    backgroundSize = label.endsWith(".svg") ? "256px" : undefined;
    displayName = label.split(".")[0];
  }

  return (
    <Group wrap="nowrap">
      <Box
        style={{
          width: "64px",
          height: "32px",
          backgroundImage: `url("${imageUrl}")`,
          flexShrink: 0,
          backgroundSize,
        }}
      />
      <Text fz="sm" fw={500}>
        {displayName}
      </Text>
    </Group>
  );
}

export default function BoardSelect() {
  const { t } = useTranslation();
  const combobox = useCombobox({
    onDropdownClose: () => combobox.resetSelectedOption(),
  });

  const [board, setBoard] = useAtom(boardImageAtom);
  const [is3d] = useAtom(is3dAtom);
  const customBoards = useAtomValue(customBoardsAtom);
  const customAssetsLoaded = useAtomValue(customAssetsLoadedAtom);

  const boardImages = is3d
    ? boardImages3d
    : [...boardImages2d, ...customBoards.map((b) => b.file_name)];

  const findCustomBoard = (fileName: string) =>
    !is3d ? customBoards.find((b) => b.file_name === fileName) : undefined;

  const options = boardImages.map((item) => (
    <Combobox.Option value={item} key={item}>
      <SelectOption
        label={item}
        is3d={is3d}
        customBoard={findCustomBoard(item)}
      />
    </Combobox.Option>
  ));

  const selected = boardImages.find((p) => p === board);

  // Reset to default when switching modes if current value doesn't exist
  useEffect(() => {
    if (!customAssetsLoaded && !is3d) return;
    if (!selected && board) {
      setBoard(boardImages[0]);
    }
  }, [is3d, selected, board, boardImages, setBoard, customAssetsLoaded]);

  return (
    <Combobox
      store={combobox}
      withinPortal={false}
      onOptionSubmit={(val) => {
        setBoard(val);
        combobox.closeDropdown();
      }}
    >
      <Combobox.Target>
        <InputBase
          component="button"
          type="button"
          pointer
          onClick={() => combobox.toggleDropdown()}
          multiline
          w="12rem"
        >
          {selected ? (
            <SelectOption
              label={selected}
              is3d={is3d}
              customBoard={findCustomBoard(selected)}
            />
          ) : (
            <Input.Placeholder>{t("Common.PickValue")}</Input.Placeholder>
          )}
        </InputBase>
      </Combobox.Target>

      <Combobox.Dropdown>
        <Combobox.Options>
          <ScrollArea.Autosize mah={200} type="always">
            {options}
          </ScrollArea.Autosize>
        </Combobox.Options>
      </Combobox.Dropdown>
    </Combobox>
  );
}