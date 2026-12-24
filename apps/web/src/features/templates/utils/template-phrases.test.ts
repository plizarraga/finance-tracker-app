import { expect, test } from "vite-plus/test";
import { buildTemplate } from "../test/template.factory.ts";
import { dueDateOf, earlyLabel, repeatLabel } from "./template-phrases.ts";

const repeating = (repeatMonths: number, nextDate: string, anchorDay = Number(nextDate.slice(8))) =>
  buildTemplate({ repeatMonths, nextDate, anchorDay });

test.each([
  [1, "2026-12-22", 22, "Cada mes, el 22"],
  [1, "2027-02-28", 31, "Cada mes, el 31"],
  [6, "2027-04-03", 3, "Cada 6 meses, el 3 de abril"],
  [12, "2027-03-14", 14, "Cada año, el 14 de marzo"],
  [24, "2027-03-14", 14, "Cada 2 años, el 14 de marzo"],
])("cada %i meses, con la siguiente el %s y el día %i: «%s»", (months, date, day, phrase) => {
  expect(repeatLabel(repeating(months, date, day))).toBe(phrase);
});

test.each([
  ["2026-12-22", "2027-01-01", "Es la del 1 de enero"],
  // 180 días y 181, ya en otro año.
  ["2026-12-22", "2027-06-20", "Es la del 20 de junio"],
  ["2026-12-22", "2027-06-21", "Es la del 21 de junio de 2027"],
  ["2026-01-01", "2026-12-31", "Es la del 31 de diciembre"],
])("vista el %s, la del %s se lee «%s»", (today, dueDate, phrase) => {
  expect(earlyLabel(dueDate, today)).toBe(phrase);
});

test("una que no se repite no dice nada", () => {
  expect(repeatLabel(buildTemplate())).toBeUndefined();
});

test.each([
  ["2026-12-22", "2026-12-22"],
  ["2026-12-20", "2026-12-20"],
  ["2026-12-23", undefined],
])("con hoy en 2026-12-22 y la siguiente el %s, la que toca es %s", (nextDate, due) => {
  expect(dueDateOf(repeating(1, nextDate), "2026-12-22")).toBe(due);
});
