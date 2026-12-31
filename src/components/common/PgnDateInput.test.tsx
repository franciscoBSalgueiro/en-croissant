import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import PgnDateInput from "./PgnDateInput";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function renderInput(props: ComponentProps<typeof PgnDateInput>) {
  const onChange = vi.fn<(value: string | undefined) => void>();
  await act(async () => {
    root.render(<PgnDateInput {...props} onChange={onChange} />);
  });
  return onChange;
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

test("shows only the year for a year-only PGN date and the raw tag while editing", async () => {
  const onChange = await renderInput({ value: "1800.??.??" });
  const input = container.querySelector("input")!;

  expect(input.value).toBe("1800");

  await act(async () => {
    input.focus();
  });
  expect(input.value).toBe("1800.??.??");

  await act(async () => {
    setInputValue(input, "1900");
  });
  expect(onChange).toHaveBeenLastCalledWith("1900");

  await act(async () => {
    input.blur();
  });
  expect(onChange).toHaveBeenLastCalledWith("1900.??.??");
});

test("renders compact month precision", async () => {
  await renderInput({ value: "1800.05.??" });
  expect(container.querySelector("input")!.value).toBe("1800.05");
});
