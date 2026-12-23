import { expect, test } from "vite-plus/test";
import { activeOptions } from "./active-options.ts";

const ITEMS = [
  { id: "a", name: "Efectivo", archived: false },
  { id: "b", name: "Vieja", archived: true },
];

test("lo archivado solo se ofrece a quien ya lo tenía", () => {
  expect(activeOptions(ITEMS)).toEqual([{ value: "a", label: "Efectivo" }]);
  expect(activeOptions(ITEMS, "b")).toEqual([
    { value: "a", label: "Efectivo" },
    { value: "b", label: "Vieja (archivada)" },
  ]);
});
