import { expect, test } from "vite-plus/test";
import { type Key, keypadCents, keypadLabel, keypadText, pressKey } from "./keypad.ts";

const type = (keys: string, from = "") =>
  keys.split("").reduce((text, key) => pressKey(text, key as Key), from);

test.each([
  ["845", 84_500, "$845"],
  ["1234.5", 123_450, "$1,234.5"],
  ["0.07", 7, "$0.07"],
  [".5", 50, "$0.5"],
  ["12.", 1_200, "$12."],
  ["", 0, "$0"],
  ["007", 700, "$7"],
])("teclear «%s» son %i centavos y se lee «%s»", (keys, cents, label) => {
  const text = type(keys);
  expect(keypadCents(text)).toBe(cents);
  expect(keypadLabel(text)).toBe(label);
});

test("admite dos decimales, un solo punto y nueve cifras en los pesos", () => {
  expect(type("1.239")).toBe("1.23");
  expect(type("1.2.3")).toBe("1.23");
  expect(type("1234567890")).toBe("123456789");
  expect(type("1119154.85")).toBe("1119154.85");
});

test("borrar quita el último carácter", () => {
  expect(type("12<")).toBe("1");
  expect(type("1<<")).toBe("");
});

test("un monto ya guardado se muestra sin decimales de sobra", () => {
  expect(keypadText(30_000)).toBe("300");
  expect(keypadText(5_750)).toBe("57.50");
  expect(keypadText(null)).toBe("");
});
