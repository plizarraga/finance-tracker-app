import { expect, test } from "vite-plus/test";
import { daysOf, monthsBeside, readMonth } from "./history.ts";

const TODAY = "2026-12-22";

test.each([
  ["un mes del histórico", "2025-03", "2025-03"],
  ["el primero del histórico", "2024-01", "2024-01"],
  ["uno de antes del histórico", "2023-12", "2026-12"],
  ["uno que todavía no llega", "2027-01", "2026-12"],
  ["uno que no existe", "2026-13", "2026-12"],
  ["nada", null, "2026-12"],
])("con %s en la dirección se abre el que toca", (_title, text, expected) => {
  expect(readMonth(text, TODAY)).toBe(expected);
});

test("un mes llega hasta su último día, también en febrero bisiesto", () => {
  expect(daysOf("2024-02")).toEqual({ from: "2024-02-01", to: "2024-02-29" });
});

test.each([
  ["a medio histórico hay de los dos lados", "2026-01", { previous: "2025-12", next: "2026-02" }],
  ["después del actual no hay", "2026-12", { previous: "2026-11", next: undefined }],
  ["antes del primero no hay", "2024-01", { previous: undefined, next: "2024-02" }],
])("%s", (_title, month, expected) => {
  expect(monthsBeside(month, TODAY)).toEqual(expected);
});
