import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { buildMovement } from "@/features/movements/test/movement.factory";
import { buildTemplate } from "@/features/templates/test/template.factory";
import { alerts, button, follow, tap, title, typeAmount, typedAmount } from "@/test/actions";
import { fail, offline } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import type { Template } from "contract";
import { LAST_PAYMENT, openCard, openPayment } from "../test/card-page.ts";
import { buildCard } from "../test/card.factory.ts";
import { BALANCED, CARD, CASH, CHECKING, NOON, OTHER_CARD, TODAY } from "../test/december-card.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

test("propone lo que falta y la cuenta del pago anterior, y registra la transferencia", async () => {
  const fromCard = buildMovement({ type: "transfer", accountId: CARD, toAccountId: CHECKING });
  const { bodies } = await openPayment([fromCard, LAST_PAYMENT]);

  await tap("Guardar");

  expect(await screen.findByText("Pago de Azul, $4,339 guardado")).toBeTruthy();
  expect(bodies("movement")).toEqual([
    {
      id: expect.any(String),
      type: "transfer",
      accountId: CASH,
      toAccountId: CARD,
      cents: 433_900,
      date: TODAY,
      name: "Pago de Azul",
      note: "",
    },
  ]);
});

/** Una transferencia a la tarjeta, con otro monto y otra cuenta que los que propone la pantalla. */
const buildPaymentTemplate = (change: Partial<Template> = {}) =>
  buildTemplate({
    type: "transfer",
    name: "Pago de tarjeta de crédito",
    note: "Desde la app del banco",
    cents: 100_000,
    accountId: CHECKING,
    toAccountId: CARD,
    categoryId: null,
    ...change,
  });

test("con una plantilla hacia la tarjeta toma su nombre y su nota, y lo demás es de la pantalla", async () => {
  const template = buildPaymentTemplate();
  const { bodies } = await openPayment([LAST_PAYMENT], { templates: () => [template] });
  await tap(/Hoy$/);
  await tap("Ayer");

  await tap("Guardar");

  expect(await screen.findByText("Pago de tarjeta de crédito, $4,339 guardado")).toBeTruthy();
  expect(bodies("movement")).toEqual([
    {
      id: expect.any(String),
      type: "transfer",
      accountId: CASH,
      toAccountId: CARD,
      cents: 433_900,
      date: "2026-12-21",
      name: "Pago de tarjeta de crédito",
      note: "Desde la app del banco",
      templateId: template.id,
    },
  ]);
});

test.each([
  ["ya tocaba", "2026-12-20", "2026-12-20", "guardado"],
  ["toca en 7 días", "2026-12-29", "2026-12-29", "guardado. Es la del 29 de diciembre"],
  ["toca en 8 días", "2026-12-30", undefined, "guardado"],
])("si la plantilla %s, el pago cumple su fecha solo a 7 días o menos", async (...args) => {
  const [, nextDate, templateDueDate, saved] = args;
  const template = buildPaymentTemplate({ repeatMonths: 1, anchorDay: 20, nextDate });
  const { bodies } = await openPayment([LAST_PAYMENT], { templates: () => [template] });

  await tap("Guardar");

  expect(await screen.findByText(`Pago de tarjeta de crédito, $4,339 ${saved}`)).toBeTruthy();
  // `toEqual` cuenta igual un campo en `undefined` y uno que no se mandó.
  expect(bodies("movement")).toEqual([
    {
      id: expect.any(String),
      type: "transfer",
      accountId: CASH,
      toAccountId: CARD,
      cents: 433_900,
      date: TODAY,
      name: template.name,
      note: template.note,
      templateId: template.id,
      templateDueDate,
    },
  ]);
});

test("una plantilla que no es una transferencia hacia la tarjeta no se usa", async () => {
  const templates = [
    buildPaymentTemplate({ id: testId(301), toAccountId: OTHER_CARD }),
    buildPaymentTemplate({ id: testId(302), accountId: CARD, toAccountId: CHECKING }),
    buildTemplate({ id: testId(303), accountId: CARD }),
  ];
  const { bodies } = await openPayment([LAST_PAYMENT], { templates: () => templates });

  await tap("Guardar");

  expect(await screen.findByText("Pago de Azul, $4,339 guardado")).toBeTruthy();
  const [sent] = bodies("movement");
  expect(sent).toMatchObject({ name: "Pago de Azul", note: "" });
  expect(sent).not.toHaveProperty("templateId");
  expect(sent).not.toHaveProperty("templateDueDate");
});

test("con varias plantillas hacia la tarjeta usa la primera de Registrar: la que ya toca", async () => {
  const templates = [
    buildPaymentTemplate({ id: testId(301), name: "Abono" }),
    buildPaymentTemplate({ id: testId(302), name: "Pago fijado", pinned: true }),
    buildPaymentTemplate({
      id: testId(303),
      name: "Pago del mes",
      repeatMonths: 1,
      anchorDay: 22,
      nextDate: TODAY,
    }),
  ];
  const { bodies } = await openPayment([LAST_PAYMENT], { templates: () => templates });

  await tap("Guardar");

  expect(await screen.findByText("Pago del mes, $4,339 guardado")).toBeTruthy();
  expect(bodies("movement")).toEqual([
    expect.objectContaining({ name: "Pago del mes", templateId: testId(303) }),
  ]);
});

test("mientras cargan las plantillas no se puede pagar, y al llegar se usa la de la tarjeta", async () => {
  const { promise, resolve } = Promise.withResolvers<Template[]>();
  const card = buildCard({ currentStatement: BALANCED });
  const { bodies } = openCard({ card, transfers: [LAST_PAYMENT], templates: () => promise });
  await follow("Ya la pagué");
  expect(await screen.findByText("Actualizando la tarjeta")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Guardar" })).toBeNull();

  resolve([buildPaymentTemplate()]);
  await title("¿Cuánto pagaste?");
  await button(/Efectivo/);
  await tap("Guardar");

  expect(await screen.findByText("Pago de tarjeta de crédito, $4,339 guardado")).toBeTruthy();
  expect(bodies("movement")).toHaveLength(1);
});

test("si las plantillas no cargan se puede pagar, con el nombre de la tarjeta", async () => {
  const { bodies } = await openPayment([LAST_PAYMENT], { templates: () => fail() });
  expect(await typedAmount()).toBe("$4,339");

  await tap("Guardar");

  expect(await screen.findByText("Pago de Azul, $4,339 guardado")).toBeTruthy();
  const [sent] = bodies("movement");
  expect(sent).toMatchObject({ name: "Pago de Azul", note: "", accountId: CASH });
  expect(sent).not.toHaveProperty("templateId");
});

test("«Deshacer» borra el pago", async () => {
  const { bodies } = await openPayment();
  await tap("Guardar");

  await tap("Deshacer");

  await waitFor(() => expect(bodies("delete")).toHaveLength(1));
  expect(bodies("movement")).toEqual([expect.objectContaining({ id: bodies("delete")[0] })]);
});

test("sin un pago anterior hay que elegir de dónde sale, y no puede ser la tarjeta", async () => {
  await openPayment([]);

  await tap("Elige de dónde sale");

  const sheet = within(await screen.findByRole("dialog", { name: "¿De dónde sale?" }));
  expect(sheet.getByRole("button", { name: "Nómina" })).toBeTruthy();
  expect(sheet.queryByRole("button", { name: "Azul" })).toBeNull();
});

test("se guardan el monto, la cuenta y la fecha que se eligen", async () => {
  const { bodies } = await openPayment([]);
  await tap("Elige de dónde sale");
  await tap("Nómina");
  await typeAmount("50");
  await tap(/Hoy$/);
  await tap("Ayer");

  await tap("Guardar");

  expect(await screen.findByText("Pago de Azul, $50 guardado")).toBeTruthy();
  expect(bodies("movement")).toEqual([
    expect.objectContaining({ cents: 5_000, accountId: CHECKING, date: "2026-12-21" }),
  ]);
});

test("dos toques seguidos registran un solo pago", async () => {
  const { bodies } = await openPayment();
  const save = await button("Guardar");

  fireEvent.click(save);
  fireEvent.click(save);

  expect(await screen.findByText("Pago de Azul, $4,339 guardado")).toBeTruthy();
  expect(bodies("movement")).toHaveLength(1);
});

test("sin red, dos toques seguidos y «Reintentar» mandan el mismo pago dos veces, no tres", async () => {
  const { bodies, failNext } = await openPayment();
  failNext(offline);
  const save = await button("Guardar");
  fireEvent.click(save);
  fireEvent.click(save);

  await tap("Reintentar");

  expect(await screen.findByText("Pago de Azul, $4,339 guardado")).toBeTruthy();
  const [first] = bodies("movement");
  expect(bodies("movement")).toEqual([first, first]);
});

const REJECTIONS = [
  ["month_closed", /^Fecha/],
  ["date_before_opening", /^Fecha/],
  ["account_archived", /^Sale de/],
] as const;

test.each(REJECTIONS)(
  "si la API responde %s, el error sale junto a su campo",
  async (code, name) => {
    const { failNext } = await openPayment();
    failNext(() => fail(422, "No se puede.", code));

    await tap("Guardar");

    expect(await screen.findByRole("button", { name, description: "No se puede." })).toBeTruthy();
    expect(alerts()).toEqual(["No se puede."]);
  },
);

test.each(REJECTIONS)("después de %s se puede volver a guardar", async (code) => {
  const { failNext } = await openPayment();
  failNext(() => fail(422, "No se puede.", code));
  await tap("Guardar");
  await screen.findByRole("alert");

  await tap("Guardar");

  expect(await screen.findByText("Pago de Azul, $4,339 guardado")).toBeTruthy();
});
