import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { alerts, tap, title } from "@/test/actions";
import { choose, field, fill, optionsOf, valueOf } from "@/test/fields";
import { offline } from "@/test/stub-api";
import { CASH, FOOD, NOON, TODAY } from "../test/december-templates.ts";
import { chooseCategory, fillNew, openNew, setNextDate } from "../test/template-form.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

test("sin repetición no enseña fecha", async () => {
  openNew();

  expect(await field("Nombre")).toBeTruthy();
  expect(screen.queryByLabelText("Próxima fecha")).toBeNull();
});

test("con solo lo necesario se guarda sin fecha ni monto, y vuelve a la lista", async () => {
  const { router, bodies } = openNew();
  await fillNew("Café", "Comida", "Efectivo");

  await tap("Guardar");

  expect(await title("Plantillas")).toBeTruthy();
  expect(router.state.location.pathname).toBe("/registrar/plantillas");
  expect(bodies("create")).toEqual([
    {
      id: expect.any(String),
      type: "expense",
      name: "Café",
      cents: null,
      accountId: CASH,
      categoryId: FOOD,
      note: "",
      pinned: false,
      repeatMonths: null,
      nextDate: null,
    },
  ]);
});

test("al activar que se repite aparece hoy", async () => {
  openNew();

  await choose("Se repite", "Otro");

  expect(await valueOf("Próxima fecha")).toBe(TODAY);
});

test("se guarda con el monto, los meses y la fecha que se escriben", async () => {
  const { bodies } = openNew();
  await fillNew("Luz", "Servicios", "Nómina");
  await fill("Monto", "1,250.50");
  await choose("Se repite", "Otro");
  await fill("Cada cuántos meses", "2");
  await setNextDate("2026-12-31");

  await tap("Guardar");

  expect(await title("Plantillas")).toBeTruthy();
  expect(bodies("create")).toEqual([
    expect.objectContaining({ cents: 125_050, repeatMonths: 2, nextDate: "2026-12-31" }),
  ]);
});

test("si se quita la repetición se guarda sin fecha", async () => {
  const { bodies } = openNew();
  await fillNew("Luz", "Servicios", "Nómina");
  await choose("Se repite", "Cada mes");
  await choose("Se repite", "No");
  const date = screen.queryByLabelText("Próxima fecha");

  await tap("Guardar");

  expect(await title("Plantillas")).toBeTruthy();
  expect(date).toBeNull();
  expect(bodies("create")).toEqual([
    expect.objectContaining({ repeatMonths: null, nextDate: null }),
  ]);
});

test("dice qué falta y no guarda", async () => {
  const { bodies } = openNew();

  await tap("Guardar");

  expect(await screen.findByText("Escribe un nombre.")).toBeTruthy();
  expect(alerts()).toEqual(["Escribe un nombre.", "Elige una categoría.", "Elige una cuenta."]);
  expect(bodies("create")).toEqual([]);
});

test("no ofrece cuentas archivadas", async () => {
  openNew();

  expect(await optionsOf("Cuenta")).toEqual(["Elige una", "Nómina", "Efectivo"]);
});

test("cambiar el tipo olvida la categoría", async () => {
  openNew();
  await chooseCategory("Comida");

  await choose("Tipo", "Ingreso");

  expect((await field("Categoría")).textContent).toBe("Elige una");
});

test("un ingreso no ofrece categorías de gasto", async () => {
  openNew();
  await choose("Tipo", "Ingreso");

  await userEvent.click(await field("Categoría"));

  expect(await screen.findByRole("dialog", { name: "¿De qué fue?" })).toBeTruthy();
  expect(await screen.findByRole("button", { name: "Sueldo" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Comida" })).toBeNull();
});

test("una transferencia no puede ir a la cuenta de la que sale", async () => {
  const { bodies } = openNew();
  await choose("Tipo", "Transferencia");
  await fill("Nombre", "Retiro");
  await choose("Sale de", "Nómina");
  await choose("A dónde va", "Nómina");

  await tap("Guardar");

  expect(await screen.findByText("Elige otra cuenta.")).toBeTruthy();
  expect(bodies("create")).toEqual([]);
});

test("una transferencia se guarda con su destino y sin categoría", async () => {
  const { bodies } = openNew();
  await choose("Tipo", "Transferencia");
  await fill("Nombre", "Retiro");
  await choose("Sale de", "Nómina");
  await choose("A dónde va", "Efectivo");

  await tap("Guardar");

  expect(await title("Plantillas")).toBeTruthy();
  expect(bodies("create")).toEqual([
    expect.objectContaining({ type: "transfer", toAccountId: CASH }),
  ]);
  expect(bodies("create")[0]).not.toHaveProperty("categoryId");
});

test("sin red lo dice", async () => {
  const { answerNext } = openNew();
  await fillNew("Café", "Comida", "Efectivo");
  answerNext("create", offline);

  await tap("Guardar");

  expect((await screen.findByRole("alert")).textContent).toContain("No hay conexión");
});

test("guardar otra vez lo que no llegó manda lo mismo", async () => {
  const { bodies, answerNext } = openNew();
  await fillNew("Café", "Comida", "Efectivo");
  answerNext("create", offline);
  await tap("Guardar");
  await screen.findByRole("alert");

  await tap("Guardar");

  expect(await title("Plantillas")).toBeTruthy();
  const [first] = bodies("create");
  expect(bodies("create")).toEqual([first, first]);
});
