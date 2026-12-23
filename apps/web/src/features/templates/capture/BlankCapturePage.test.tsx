import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { buildMovement } from "@/features/movements/test/movement.factory";
import { alerts, button, sheetOptions, tap, tapInSheet, title, typeAmount } from "@/test/actions";
import { field, valueOf } from "@/test/fields";
import { fail } from "@/test/stub-api";
import { chooseCategory, openBlank } from "../test/capture-page.ts";
import { ARCHIVED_ACCOUNT, CASH, CHECKING, FOOD, NOON, TODAY } from "../test/december-templates.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

test("propone la cuenta del último gasto", async () => {
  await openBlank({ last: { expense: buildMovement({ accountId: CASH }) } });

  expect(await button(/Efectivo/)).toBeTruthy();
});

test("si la última cuenta ya se archivó, propone la primera activa", async () => {
  await openBlank({ last: { expense: buildMovement({ accountId: ARCHIVED_ACCOUNT }) } });

  expect(await button(/Nómina/)).toBeTruthy();
});

test("pide la categoría antes de guardar, y se guarda con ella", async () => {
  const { bodies } = await openBlank({ last: { expense: buildMovement({ accountId: CASH }) } });
  await button(/Efectivo/);
  await typeAmount("120");
  await chooseCategory("Comida");

  await tap("Guardar");

  expect(await screen.findByText("Comida, Efectivo")).toBeTruthy();
  expect(bodies("record")).toEqual([
    {
      id: expect.any(String),
      type: "expense",
      name: "",
      note: "",
      cents: 12_000,
      date: TODAY,
      accountId: CASH,
      categoryId: FOOD,
    },
  ]);
});

test("cambiar el tipo propone la cuenta de ese tipo y olvida la categoría", async () => {
  await openBlank({ last: { income: buildMovement({ type: "income", accountId: CASH }) } });
  await typeAmount("9");
  await chooseCategory("Comida");
  await tap("Gasto");

  await tap("Ingreso");

  expect(await button(/Efectivo/)).toBeTruthy();
  expect(await button("Elige la categoría")).toBeTruthy();
});

test("se puede registrar un gasto, un ingreso o una transferencia", async () => {
  await openBlank();

  await tap("Gasto");

  expect(await sheetOptions("¿Qué es?")).toEqual(["Gasto", "Ingreso", "Transferencia"]);
});

test("un ingreso solo ofrece categorías de ingreso", async () => {
  await openBlank();
  await tap("Gasto");
  await tap("Ingreso");

  await tap("Categoría");

  expect(await sheetOptions("¿De qué fue?")).toEqual(["Sueldo"]);
});

test("una transferencia no puede ir a la misma cuenta", async () => {
  await openBlank();
  await tap("Gasto");
  await tap("Transferencia");
  await typeAmount("70");

  await tap("Elige a dónde va");

  expect(await sheetOptions("¿A dónde va?")).toEqual(["Efectivo"]);
});

test("al elegir como origen la que era el destino, pide otro", async () => {
  await openBlank();
  await tap("Gasto");
  await tap("Transferencia");
  await tap("A dónde va");
  await tap("Efectivo");
  await tap(/^Sale de: ?Nómina/);
  await tap("Efectivo");

  await typeAmount("70");

  expect(await button(/^Sale de: ?Efectivo/)).toBeTruthy();
  expect(await button("Elige a dónde va")).toBeTruthy();
});

test("una transferencia se guarda con su origen y su destino, sin categoría", async () => {
  const { bodies } = await openBlank({
    last: { transfer: buildMovement({ type: "transfer", accountId: CASH }) },
  });
  await tap("Gasto");
  await tap("Transferencia");
  await tap("A dónde va");
  await tap("Nómina");
  await typeAmount("70");

  await tap("Guardar");

  expect(await screen.findByText("De Efectivo a Nómina")).toBeTruthy();
  expect(bodies("record")).toEqual([
    {
      id: expect.any(String),
      type: "transfer",
      name: "",
      note: "",
      cents: 7_000,
      date: TODAY,
      accountId: CASH,
      toAccountId: CHECKING,
    },
  ]);
});

/** Registra $35 de «Pilas», en Comida. */
async function saveBatteries() {
  const opened = await openBlank();
  await tap("Nombre");
  await userEvent.type(await screen.findByRole("textbox", { name: "Nombre" }), "Pilas{Enter}");
  await button(/Pilas/);
  await typeAmount("35");
  await chooseCategory("Comida");
  await tap("Guardar");
  return opened;
}

test("lleva nombre si se quiere", async () => {
  const { bodies } = await saveBatteries();

  expect(await screen.findByText("Pilas, Nómina")).toBeTruthy();
  expect(bodies("record")).toEqual([expect.objectContaining({ name: "Pilas" })]);
});

test("«Guardar como plantilla» abre una nueva con lo registrado", async () => {
  const { router } = await saveBatteries();

  await tap("Guardar como plantilla");

  expect(await title("Nueva plantilla")).toBeTruthy();
  expect(router.state.location.pathname).toBe("/registrar/plantillas/nueva");
  expect([
    await valueOf("Nombre"),
    await valueOf("Monto"),
    (await field("Categoría")).textContent,
  ]).toEqual(["Pilas", "35.00", "Comida"]);
});

test("la plantilla que sale de un movimiento no lleva fecha", async () => {
  await saveBatteries();

  await tap("Guardar como plantilla");

  expect(await title("Nueva plantilla")).toBeTruthy();
  expect(await valueOf("Nombre")).toBe("Pilas");
  expect(screen.queryByLabelText("Próxima fecha")).toBeNull();
});

const REJECTIONS = [
  ["month_closed", /Hoy$/],
  ["date_before_opening", /Hoy$/],
  ["account_archived", /^Cuenta/],
  ["category_archived", /^Categoría/],
] as const;

test.each(REJECTIONS)(
  "si la API responde %s, el error sale junto a su campo",
  async (code, name) => {
    const { answerNext } = await openBlank();
    await typeAmount("5");
    await chooseCategory("Comida");
    answerNext("record", () => fail(422, "No se puede.", code));

    await tap("Guardar");

    expect(await screen.findByRole("button", { name, description: "No se puede." })).toBeTruthy();
    expect(alerts()).toEqual(["No se puede."]);
  },
);

test.each(REJECTIONS)("después de %s se puede volver a guardar", async (code) => {
  const { answerNext } = await openBlank();
  await typeAmount("5");
  await chooseCategory("Comida");
  answerNext("record", () => fail(422, "No se puede.", code));
  await tap("Guardar");
  await screen.findByRole("alert");

  await tap("Guardar");

  expect(await button("Listo")).toBeTruthy();
});

test.each([
  ["account_archived", /^Sale de/],
  ["same_account", /^A dónde va/],
])("en una transferencia, el error de %s se lee en su celda", async (code, name) => {
  const { answerNext } = await openBlank();
  await tap("Gasto");
  await tap("Transferencia");
  await typeAmount("5");
  await tap("Elige a dónde va");
  await tapInSheet("¿A dónde va?", "Efectivo");
  answerNext("record", () => fail(422, "No se puede.", code));

  await tap("Guardar");

  expect(await screen.findByRole("button", { name, description: "No se puede." })).toBeTruthy();
});
