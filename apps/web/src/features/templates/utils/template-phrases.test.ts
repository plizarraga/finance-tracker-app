import { expect, test } from "vite-plus/test";
import { makeTemplate } from "../test/template.factory.ts";
import { dueLabel, repeatLabel } from "./template-phrases.ts";

const repeating = (repeatMonths: number, nextDate: string, anchorDay = Number(nextDate.slice(8))) =>
  makeTemplate({ repeatMonths, nextDate, anchorDay });

test.each([
  [1, "2026-12-22", 22, "Cada mes, el 22"],
  [1, "2027-02-28", 31, "Cada mes, el 31"],
  [6, "2027-04-03", 3, "Cada 6 meses, el 3 de abril"],
  [12, "2027-03-14", 14, "Cada año, el 14 de marzo"],
  [24, "2027-03-14", 14, "Cada 2 años, el 14 de marzo"],
])("cada %i meses, con la siguiente el %s y el día %i: «%s»", (months, date, day, phrase) => {
  expect(repeatLabel(repeating(months, date, day))).toBe(phrase);
});

test("una que no se repite no dice nada", () => {
  expect(repeatLabel(makeTemplate())).toBeUndefined();
});

test.each([
  ["2026-12-22", "Toca hoy"],
  ["2026-12-20", "Tocaba el 20 de diciembre"],
  ["2025-12-20", "Tocaba el 20 de diciembre de 2025"],
  ["2026-12-23", undefined],
])("con hoy en 2026-12-22 y la fecha %s: %s", (nextDate, phrase) => {
  expect(dueLabel(repeating(1, nextDate), "2026-12-22")).toBe(phrase);
});
