import { expect, test } from "vite-plus/test";
import { closedSummary, nextToReconcile } from "./progress.ts";

const rows = (...differences: (number | null)[]) =>
  differences.map((differenceCents, i) => ({ accountId: `cuenta ${i}`, differenceCents }));

test.each([
  ["sigue con la próxima que falta", rows(0, 0, null, 5), "cuenta 0", "cuenta 2"],
  ["después de la última vuelve a la primera que falta", rows(null, 0, 0), "cuenta 2", "cuenta 0"],
  ["una que dejó de cuadrar cuenta como faltante", rows(-1, 0), "cuenta 1", "cuenta 0"],
  ["sin estar en ninguna empieza por la primera que falta", rows(0, null), undefined, "cuenta 1"],
  ["no propone la misma en la que se está", rows(null, 0), "cuenta 0", undefined],
  ["si todas cuadran no hay siguiente", rows(0, 0), "cuenta 0", undefined],
])("%s", (_title, accounts, current, expected) => {
  expect(nextToReconcile(accounts, current)?.accountId).toBe(expected);
});

test.each([
  [["checking", "cash", "credit"], "Tus 3 cuentas cuadran con el banco y el efectivo."],
  [["checking", "investment"], "Tus 2 cuentas cuadran con el banco."],
  [["checking"], "Tu cuenta cuadra con el banco."],
  [["cash"], "Tu cuenta cuadra con el efectivo."],
] as const)("al cerrar con %j dice «%s»", (kinds, expected) => {
  expect(closedSummary([...kinds])).toBe(expected);
});
