import { expect, test } from "vite-plus/test";
import { testId } from "@/test/test-id";
import { makeAccount, makeCategory, makeMovement } from "../test/movement.factory.ts";
import { describeMovement, namesOf } from "./describe-movement.ts";

const names = namesOf(
  [makeAccount(testId(101), "Nómina"), makeAccount(testId(102), "Vieja", { archived: true })],
  [makeCategory(testId(201), "Gimnasio", { archived: true })],
);

test("usa el nombre del movimiento y el de su cuenta", () => {
  expect(describeMovement(makeMovement(), names)).toEqual({ title: "Despensa", detail: "Nómina" });
});

test("sin nombre usa la categoría, aunque esté archivada", () => {
  const movement = makeMovement({ name: "", categoryId: testId(201) });
  expect(describeMovement(movement, names)).toEqual({ title: "Gimnasio", detail: "Nómina" });
});

test("con nombre, el detalle dice su categoría y su cuenta", () => {
  const movement = makeMovement({ categoryId: testId(201) });
  expect(describeMovement(movement, names).detail).toBe("Gimnasio\u00a0· Nómina");
});

test("sin nombre ni categoría usa el tipo", () => {
  expect(describeMovement(makeMovement({ name: "", type: "adjustment" }), names).title).toBe(
    "Ajuste",
  );
});

test("una transferencia dice de qué cuenta a cuál, incluidas las archivadas", () => {
  const movement = makeMovement({
    type: "transfer",
    accountId: testId(102),
    toAccountId: testId(101),
  });
  expect(describeMovement(movement, names).detail).toBe("Vieja a Nómina");
});
