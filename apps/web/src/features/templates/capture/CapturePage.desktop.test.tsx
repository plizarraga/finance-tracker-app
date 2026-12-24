import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { alerts, button, tap, tapInSheet, title } from "@/test/actions";
import { errorOf, field, fill, valueOf } from "@/test/fields";
import { fail } from "@/test/stub-api";
import { onDesktop } from "@/test/viewport";
import { chooseCategory, openBlank, openCapture } from "../test/capture-page.ts";
import { CHECKING, FOOD, GROCERIES, NOON, PHONE, TODAY } from "../test/december-templates.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON });
  onDesktop();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("sin plantilla es «Nuevo movimiento», y el tipo es una fila más", async () => {
  await openBlank();

  expect(await title("Nuevo movimiento")).toBeTruthy();
  await tap("Tipo: Gasto");
  await tapInSheet("¿Qué es?", "Transferencia");

  expect(await button("Tipo: Transferencia")).toBeTruthy();
  expect(await button(/^A dónde va: /)).toBeTruthy();
  expect(await title("Nuevo movimiento")).toBeTruthy();
});

test("el monto se escribe en su campo, sin teclado en pantalla, y se guarda en centavos", async () => {
  const { bodies } = await openBlank();
  expect(screen.queryByRole("button", { name: "Punto decimal" })).toBeNull();
  await fill("Monto", "1,234.5");

  await chooseCategory("Comida");
  await tap("Guardar");

  expect(await button("Listo")).toBeTruthy();
  expect(bodies("record")).toEqual([
    expect.objectContaining({
      type: "expense",
      cents: 123_450,
      date: TODAY,
      accountId: CHECKING,
      categoryId: FOOD,
    }),
  ]);
});

test("con plantilla el título es su nombre y se cambia ahí mismo", async () => {
  const { bodies } = await openCapture(PHONE);
  expect(await valueOf("Monto")).toBe("$300.00");

  await tap("Celular, cambiar nombre");
  await userEvent.type(await screen.findByRole("textbox", { name: "Nombre" }), ": recarga");
  await tap("Listo");
  expect(await title(/^Celular: recarga/)).toBeTruthy();
  await tap("Guardar");

  expect(await screen.findByText("Celular: recarga, Nómina")).toBeTruthy();
  expect(bodies("record")).toEqual([expect.objectContaining({ name: "Celular: recarga" })]);
});

test("sin red queda en el teléfono, y «Deshacer» vuelve a lo escrito", async () => {
  const { disconnect } = await openCapture(GROCERIES);
  disconnect();
  await fill("Monto", "99");
  await tap("Guardar");
  await title(/^Por enviar:/);

  await tap("Deshacer");

  await field("Monto");
  expect(await valueOf("Monto")).toBe("$99.00");
});

test("si la API no acepta la fecha, el error queda en su fila y lo escrito se conserva", async () => {
  const { answerNext } = await openCapture(PHONE);
  answerNext("record", () => fail(409, "Diciembre ya está cerrado.", "month_closed"));

  await tap("Guardar");

  await screen.findByRole("alert");
  expect(alerts()).toEqual(["Diciembre ya está cerrado."]);
  expect(await errorOf("Fecha: Hoy")).toBe("Diciembre ya está cerrado.");
  expect(await valueOf("Monto")).toBe("$300.00");
});
