import { expect, test } from "vite-plus/test";
import { compareMonth } from "./compare-month.ts";

const TODAY = "2026-12-22";

test.each([
  ["menos", 820_000, "Gastaste $298.00 menos que tu promedio."],
  ["más", 859_800, "Gastaste $100.00 más que tu promedio."],
  ["lo mismo", 849_800, "Gastaste lo mismo que tu promedio."],
])("un mes terminado dice si se gastó %s que el promedio", (_title, cents, expected) => {
  const average = { cents: 849_800, months: 12 };

  const { phrase, detail } = compareMonth({ month: "2026-11", today: TODAY, cents, average });

  expect(phrase).toBe(expected);
  expect(detail).toBe("En promedio fueron $8,498.00 al mes en los 12 meses anteriores.");
});

test("el mes actual va a medias: dice cuánto va y cuánto es un mes completo, sin decir más ni menos", () => {
  const average = { cents: 849_800, months: 12 };

  const texts = compareMonth({ month: "2026-12", today: TODAY, cents: 100, average });

  expect(texts).toEqual({
    phrase: "Es lo que llevas gastado en diciembre.",
    detail: "Un mes completo son $8,498.00 en promedio, según los 12 meses anteriores.",
  });
});

test("con un solo mes anterior lo dice en singular", () => {
  const average = { cents: 100_000, months: 1 };

  const { detail } = compareMonth({ month: "2026-11", today: TODAY, cents: 0, average });

  expect(detail).toBe("Fueron $1,000.00 el mes anterior, el único para comparar.");
});

test("en el mes actual con un solo mes anterior lo dice en singular", () => {
  const average = { cents: 100_000, months: 1 };

  const { detail } = compareMonth({ month: "2026-12", today: TODAY, cents: 0, average });

  expect(detail).toBe("El mes anterior, el único para comparar, fueron $1,000.00.");
});

test("sin meses anteriores no compara, y lo dice", () => {
  const texts = compareMonth({ month: "2024-01", today: TODAY, cents: 500, average: null });

  expect(texts).toEqual({
    phrase: "Es lo que gastaste en enero.",
    detail: "Todavía no hay meses anteriores con gastos para comparar.",
  });
});
