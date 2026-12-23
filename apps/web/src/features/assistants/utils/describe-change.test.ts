import type { MovementSnapshot } from "contract";
import { expect, test } from "vite-plus/test";
import { testId } from "@/test/test-id";
import { buildSnapshot } from "../test/assistant-change.factory.ts";
import { describeChange } from "./describe-change.ts";

const TODAY = "2026-12-23";
const NAMES = new Map([
  [testId(101), "Nómina"],
  [testId(102), "Efectivo"],
  [testId(201), "Hogar"],
  [testId(202), "Salud"],
]);

type Change = Partial<MovementSnapshot>;

test.each<[string, Change, Change]>([
  ["Tipo: de gasto a ingreso", { type: "expense" }, { type: "income" }],
  ["Monto: de $800.00 a $845.00", { cents: 80000 }, { cents: 84500 }],
  ["Fecha: de 20 dic a ayer", { date: "2026-12-20" }, { date: "2026-12-22" }],
  ["Nombre: de «Pan» a «Cena»", { name: "Pan" }, { name: "Cena" }],
  ["Nombre: de sin nombre a «Cena»", { name: "" }, { name: "Cena" }],
  ["Categoría: de Hogar a Salud", { categoryId: testId(201) }, { categoryId: testId(202) }],
  ["Categoría: de Hogar a ninguna", { categoryId: testId(201) }, { categoryId: null }],
  ["Cuenta: de Nómina a Efectivo", { accountId: testId(101) }, { accountId: testId(102) }],
  ["Cuenta de destino: de ninguna a Efectivo", {}, { toAccountId: testId(102) }],
  ["Corte: de ninguno a 15 dic", {}, { statementDate: "2026-12-15" }],
  ["Nota: de «Con Ana» a sin nota", { note: "Con Ana" }, { note: "" }],
])("«%s»", (line, before, after) => {
  const lines = describeChange(buildSnapshot(before), buildSnapshot(after), NAMES, TODAY);

  expect(lines).toEqual([line]);
});

test("varios campos salen en su orden, y los que siguen igual no salen", () => {
  const before = buildSnapshot();
  const after = buildSnapshot({ note: "Con Ana", cents: 90000 });

  const lines = describeChange(before, after, NAMES, TODAY);

  expect(lines).toEqual(["Monto: de $845.00 a $900.00", "Nota: de sin nota a «Con Ana»"]);
});

test("si nada cambió no dice nada", () => {
  const lines = describeChange(buildSnapshot(), buildSnapshot(), NAMES, TODAY);

  expect(lines).toEqual([]);
});
