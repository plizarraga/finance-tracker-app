import { render } from "@testing-library/react";
import { expect, test } from "vite-plus/test";
import { Amount } from "./Amount.tsx";

test.each([
  ["expense", 84_500, "Gasto, −$845.00"],
  ["income", 1_250_000, "Ingreso, +$12,500.00"],
  ["transfer", 300_000, "Transferencia, $3,000.00"],
  ["adjustment", 1_575, "Ajuste, +$15.75"],
  ["adjustment", -1_575, "Ajuste, −$15.75"],
] as const)("un movimiento «%s» de %i centavos se lee «%s»", (type, cents, text) => {
  const { container } = render(<Amount type={type} cents={cents} />);

  expect(container.textContent).toBe(text);
});

test("el de una plantilla lleva el mismo signo, sin centavos si son cero", () => {
  const { container } = render(<Amount type="expense" cents={30_000} isPlanned />);

  expect(container.textContent).toBe("Gasto, −$300");
});
