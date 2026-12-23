import { expect, test } from "vite-plus/test";
import { testId } from "@/test/test-id";
import { selectionStatus } from "./purchase-selection.ts";
import { buildPurchase } from "../test/card.factory.ts";

const TAXI = buildPurchase({ id: testId(1), name: "Compra 1", cents: 18_000 });
const LUNCH = buildPurchase({ id: testId(2), name: "Compra 2", cents: 9_050 });

test.each([
  ["sin elegir falta toda la diferencia", [], { kind: "missing", cents: 18_000 }],
  ["la que da justo cuadra", [TAXI.id], { kind: "balanced" }],
  ["una menor deja algo por encontrar", [LUNCH.id], { kind: "missing", cents: 8_950 }],
  ["las dos se pasan", [TAXI.id, LUNCH.id], { kind: "exceeded", cents: 9_050 }],
  ["una que ya no está en la lista no cuenta", ["otra"], { kind: "missing", cents: 18_000 }],
] as const)("%s", (_, ids, expected) => {
  expect(selectionStatus([TAXI, LUNCH], ids, 18_000)).toEqual(expected);
});

test("por un centavo no cuadra", () => {
  expect(selectionStatus([TAXI], [TAXI.id], 18_001)).toEqual({ kind: "missing", cents: 1 });
});
