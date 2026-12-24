import { expect, test } from "vite-plus/test";
import { averageBefore, averageWindow, isHabitual, perMonth } from "./averages.ts";

const MONTH = "2026-12";

test("la ventana son los doce meses completos anteriores, sin el que se mira", () => {
  expect(averageWindow(MONTH)).toEqual({ from: "2025-12-01", to: "2026-11-30" });
});

test("sin gastos en meses anteriores no hay con qué comparar", () => {
  const months = [{ month: MONTH, cents: 90_000 }];

  expect(averageBefore(MONTH, months)).toBeNull();
});

test("sin ningún gasto tampoco hay promedio", () => {
  expect(averageBefore(MONTH, [])).toBeNull();
});

test.each([
  [
    "divide entre los meses que hay desde el primer gasto",
    [
      { month: "2026-10", cents: 10_000 },
      { month: "2026-11", cents: 30_000 },
    ],
    { cents: 20_000, months: 2 },
  ],
  [
    "un mes posterior sin gastos cuenta como cero",
    [
      { month: "2026-09", cents: 10_000 },
      { month: "2026-11", cents: 20_000 },
    ],
    { cents: 10_000, months: 3 },
  ],
  [
    "ni el mes que se mira ni los siguientes entran",
    [
      { month: "2026-11", cents: 10_000 },
      { month: MONTH, cents: 990_000 },
      { month: "2027-01", cents: 990_000 },
    ],
    { cents: 10_000, months: 1 },
  ],
  [
    "lo de hace más de doce meses no se suma, pero sí dice que ya había historia",
    [
      { month: "2025-11", cents: 990_000 },
      { month: "2025-12", cents: 12_000 },
    ],
    { cents: 1_000, months: 12 },
  ],
  [
    "con gastos solo hace más de un año, el promedio es cero",
    [{ month: "2024-03", cents: 50_000 }],
    { cents: 0, months: 12 },
  ],
  [
    "redondea al centavo",
    [
      { month: "2026-09", cents: 100 },
      { month: "2026-10", cents: 0 },
      { month: "2026-11", cents: 100 },
    ],
    { cents: 67, months: 3 },
  ],
])("%s", (_title, months, expected) => {
  expect(averageBefore(MONTH, months)).toEqual(expected);
});

test("el orden en que llegan los meses no cambia el promedio", () => {
  const months = [
    { month: "2026-11", cents: 30_000 },
    { month: "2026-09", cents: 30_000 },
  ];

  expect(averageBefore(MONTH, months)).toEqual({ cents: 20_000, months: 3 });
});

test("lo de una categoría se reparte entre los mismos meses que el total", () => {
  expect(perMonth(10_000, 3)).toBe(3_333);
});

test.each([
  [8, false],
  [9, true],
  [12, true],
])("con gasto en %i de los doce meses anteriores, ¿es habitual? %s", (months, expected) => {
  expect(isHabitual(months)).toBe(expected);
});
