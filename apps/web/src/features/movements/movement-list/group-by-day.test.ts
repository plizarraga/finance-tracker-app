import { expect, test } from "vite-plus/test";
import { makeMovement } from "../test/movement.factory.ts";
import { groupByDay } from "./group-by-day.ts";

test("agrupa por día sin cambiar el orden, también si un día viene en dos páginas", () => {
  const at = (id: string, date: string) => makeMovement({ id, date });
  const days = groupByDay([
    at("a", "2026-12-22"),
    at("b", "2026-12-22"),
    at("c", "2026-12-20"),
    at("d", "2026-12-20"),
  ]);
  expect(days.map((day) => [day.date, day.movements.map((m) => m.id)])).toEqual([
    ["2026-12-22", ["a", "b"]],
    ["2026-12-20", ["c", "d"]],
  ]);
});

test("sin movimientos no hay días", () => {
  expect(groupByDay([])).toEqual([]);
});
