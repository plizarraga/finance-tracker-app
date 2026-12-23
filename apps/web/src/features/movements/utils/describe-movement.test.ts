import { expect, test } from "vite-plus/test";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
import { testId } from "@/test/test-id";
import { buildMovement } from "../test/movement.factory.ts";
import { describeMovement, namesOf } from "./describe-movement.ts";

const names = namesOf(
  [
    buildAccount({ id: testId(101), name: "Nómina" }),
    buildAccount({ id: testId(102), name: "Vieja", archived: true }),
  ],
  [buildCategory({ id: testId(201), name: "Gimnasio", archived: true })],
);

test("usa el nombre del movimiento y el de su cuenta", () => {
  expect(describeMovement(buildMovement(), names)).toMatchObject({
    title: "Despensa",
    detail: "Nómina",
  });
});

test("sin nombre usa la categoría, aunque esté archivada", () => {
  const movement = buildMovement({ name: "", categoryId: testId(201) });
  expect(describeMovement(movement, names)).toMatchObject({ title: "Gimnasio", detail: "Nómina" });
});

test("con nombre, el detalle dice su categoría y su cuenta", () => {
  const movement = buildMovement({ categoryId: testId(201) });
  expect(describeMovement(movement, names).detail).toBe("Gimnasio\u00a0· Nómina");
});

test("sin nombre ni categoría usa el tipo", () => {
  expect(describeMovement(buildMovement({ name: "", type: "adjustment" }), names).title).toBe(
    "Ajuste",
  );
});

test("una transferencia dice de qué cuenta a cuál, incluidas las archivadas", () => {
  const movement = buildMovement({
    type: "transfer",
    accountId: testId(102),
    toAccountId: testId(101),
  });
  expect(describeMovement(movement, names).detail).toBe("Vieja a Nómina");
});
