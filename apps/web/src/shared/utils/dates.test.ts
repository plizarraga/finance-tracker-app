import { expect, test } from "vite-plus/test";
import { dayLabel, fullDate, monthName, shortDate } from "./dates.ts";

test.each([
  ["2026-12-23", "Mañana"],
  ["2026-12-22", "Hoy"],
  ["2026-12-21", "Ayer"],
  ["2026-12-20", "Domingo 20"],
  ["2026-09-20", "Domingo 20 de septiembre"],
  ["2025-12-22", "Lunes 22 de diciembre de 2025"],
])("con hoy en 2026-12-22, %s es «%s»", (date, label) => {
  expect(dayLabel(date, "2026-12-22")).toBe(label);
});

test("ayer y mañana cruzan de mes y de año", () => {
  expect(dayLabel("2026-12-31", "2027-01-01")).toBe("Ayer");
  expect(dayLabel("2027-01-01", "2026-12-31")).toBe("Mañana");
  expect(dayLabel("2026-12-30", "2027-01-01")).toBe("Miércoles 30 de diciembre de 2026");
});

test("fecha corta y nombre del mes", () => {
  expect(shortDate("2026-12-02")).toBe("2 dic");
  expect(shortDate("2026-09-22")).toBe("22 sep");
  expect(monthName("2026-01")).toBe("Enero");
});

test("el año solo se dice si es otro", () => {
  expect(fullDate("2026-12-20", "2026-12-22")).toBe("20 de diciembre");
  expect(fullDate("2025-12-02", "2026-12-22")).toBe("2 de diciembre de 2025");
});
