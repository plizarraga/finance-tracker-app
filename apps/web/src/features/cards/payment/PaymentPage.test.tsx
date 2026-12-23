import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { buildMovement } from "@/features/movements/test/movement.factory";
import { alerts, button, tap, typeAmount } from "@/test/actions";
import { fail, offline } from "@/test/stub-api";
import { LAST_PAYMENT, openPayment } from "../test/card-page.ts";
import { CARD, CASH, CHECKING, NOON, TODAY } from "../test/december-card.ts";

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
      name: "",
      note: "",
    },
  ]);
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
