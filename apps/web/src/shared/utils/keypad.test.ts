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

test.each([
  ["dos decimales", "1.239", "1.23"],
  ["un solo punto", "1.2.3", "1.23"],
  ["nueve cifras en los pesos", "1234567890", "123456789"],
  ["decimales después de siete cifras", "1119154.85", "1119154.85"],
])("admite %s", (_title, keys, expected) => {
  expect(type(keys)).toBe(expected);
});

test.each([
  ["quita el último carácter", "12<", "1"],
  ["sin nada escrito no hace nada", "1<<", ""],
])("borrar %s", (_title, keys, expected) => {
  expect(type(keys)).toBe(expected);
});

test("un monto ya guardado se muestra sin decimales de sobra", () => {
  expect(keypadText(30_000)).toBe("300");
  expect(keypadText(5_750)).toBe("57.50");
  expect(keypadText(null)).toBe("");
});
