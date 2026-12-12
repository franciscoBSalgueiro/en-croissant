import { Button, Input, SimpleGrid, type SimpleGridProps, Stack, Tooltip } from "@mantine/core";
import type { ReactNode } from "react";

interface ToggleButtonGroupProps<T> {
  label: string;
  options: ToggleButtonGroupOption<T>[];
  includeTooltips?: boolean;
  cols: SimpleGridProps["cols"];
  toggleOption(option: T): void;
}

export interface ToggleButtonGroupOption<T> {
  content: ReactNode;
  name: string;
  value: T;
  isToggled: boolean;
}

function ToggleButtonGroup<T>(props: ToggleButtonGroupProps<T>) {
  const getButton = (option: ToggleButtonGroupOption<T>) => (
    <Button
      key={option.name}
      aria-label={option.name}
      aria-pressed={option.isToggled}
      variant={option.isToggled ? "light" : "default"}
      bd={option.isToggled ? "1px solid var(--mantine-primary-color-filled)" : undefined}
      radius="sm"
      px={0}
      miw={0}
      onClick={() => props.toggleOption(option.value)}
    >
      {option.content}
    </Button>
  );

  return (
    <Stack gap={6} role="group" aria-label={props.label}>
      <Input.Label component="span">{props.label}</Input.Label>
      <SimpleGrid type="container" cols={props.cols} spacing={6}>
        {props.options.map((option) => {
          if (props.includeTooltips) {
            return (
              <Tooltip
                label={option.name}
                key={option.name}
                events={{ hover: true, focus: true, touch: false }}
              >
                {getButton(option)}
              </Tooltip>
            );
          }
          return getButton(option);
        })}
      </SimpleGrid>
    </Stack>
  );
}

export default ToggleButtonGroup;
