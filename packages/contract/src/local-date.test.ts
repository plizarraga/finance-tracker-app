import { expect, test } from "vite-plus/test";
import { monthLabel } from "./closings.ts";
import { fullDate, longDate, monthName } from "./local-date.ts";

test("el nombre del mes sale de un día o de un mes", () => {
  expect(monthName("2026-01")).toBe("Enero");
  expect(monthName("2026-12-22")).toBe("Diciembre");
});

test("el año solo se dice si es otro", () => {
  expect(fullDate("2026-12-20", "2026-12-22")).toBe("20 de diciembre");
  expect(fullDate("2025-12-02", "2026-12-22")).toBe("2 de diciembre de 2025");
});

test("la fecha larga y la etiqueta del mes siempre llevan el año", () => {
  expect(longDate("2026-03-01")).toBe("1 de marzo de 2026");
  expect(monthLabel("2026-09")).toBe("Septiembre de 2026");
});
