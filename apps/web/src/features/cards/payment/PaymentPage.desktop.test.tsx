import { screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { alerts, follow, tap, title } from "@/test/actions";
import { errorOf, fill, valueOf } from "@/test/fields";
import { fail } from "@/test/stub-api";
import { onDesktop } from "@/test/viewport";
import { LAST_PAYMENT, openCard } from "../test/card-page.ts";
import { buildCard } from "../test/card.factory.ts";
import { BALANCED, CARD, CASH, CHECKING, NOON, TODAY } from "../test/december-card.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON });
  onDesktop();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function openPayment(transfers = [LAST_PAYMENT]) {
  const opened = openCard({ card: buildCard({ currentStatement: BALANCED }), transfers });
  await follow("Ya la pagué");
  await title("Pago de «Azul»");
  return opened;
}

test("propone el monto, la cuenta y el día en sus filas, y registra la transferencia", async () => {
  const { bodies } = await openPayment();
  await screen.findByRole("button", { name: "Sale de: Efectivo" });
  expect(screen.getByRole("button", { name: "Fecha: Hoy" })).toBeTruthy();

  await fill("Monto", "50");
  await tap("Guardar");

  expect(await title("Azul")).toBeTruthy();
  expect(bodies("movement")).toEqual([
    expect.objectContaining({
      type: "transfer",
      accountId: CASH,
      toAccountId: CARD,
      cents: 5_000,
      date: TODAY,
    }),
  ]);
});

test("sin un pago anterior, el botón dice que falta la cuenta y abre su hoja", async () => {
  const { bodies } = await openPayment([]);
  await fill("Monto", "50");

  await tap("Elige de dónde sale");
  await tap("Nómina");
  await tap("Guardar");

  expect(await title("Azul")).toBeTruthy();
  expect(bodies("movement")).toEqual([expect.objectContaining({ accountId: CHECKING })]);
});

test("si la API no acepta la fecha, el error queda en su fila", async () => {
  const { failNext } = await openPayment();
  await fill("Monto", "50");
  failNext(() => fail(422, "Ese mes ya está cerrado.", "month_closed"));

  await tap("Guardar");

  await screen.findByRole("alert");
  expect(alerts()).toEqual(["Ese mes ya está cerrado."]);
  expect(await errorOf("Fecha: Hoy")).toBe("Ese mes ya está cerrado.");
  expect(await valueOf("Monto")).toBe("$50.00");
});
