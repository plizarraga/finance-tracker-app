import { screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { alerts, button, follow, tap, typedAmount } from "@/test/actions";
import { fail } from "@/test/stub-api";
import { openCard, openMissingPurchase } from "../test/card-page.ts";
import { buildCard } from "../test/card.factory.ts";
import { ASKS_MORE, NOON, PAGE } from "../test/december-card.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

const monthClosed = () => fail(422, "Diciembre ya está cerrado.", "month_closed");

test("abre Otro con la tarjeta y la diferencia, y avisa que hoy cae después del corte", async () => {
  openCard({ card: buildCard({ currentStatement: ASKS_MORE }) });

  await follow("Registrar la que falta");

  expect(await button(/Azul/)).toBeTruthy();
  expect(await typedAmount()).toBe("$100");
  expect(await screen.findByText(/El corte fue el 12 de diciembre/)).toBeTruthy();
});

test("al guardarla vuelve a la tarjeta", async () => {
  const { router } = await openMissingPurchase();

  await tap("Guardar");

  expect(await screen.findByText("Comida, $100 guardado")).toBeTruthy();
  expect(router.state.location.pathname).toBe(PAGE);
});

test("si cae en un mes cerrado, el error se lee junto a la fecha", async () => {
  const api = await openMissingPurchase();
  api.failNext(monthClosed);

  await tap("Guardar");

  expect(
    await screen.findByRole("button", { name: /Hoy$/, description: "Diciembre ya está cerrado." }),
  ).toBeTruthy();
  expect(alerts()).toEqual(["Diciembre ya está cerrado."]);
});

test("elegir otra fecha quita el error", async () => {
  const api = await openMissingPurchase();
  api.failNext(monthClosed);
  await tap("Guardar");
  await screen.findByRole("alert");
  await tap(/Hoy$/);

  await tap("Ayer");

  expect(await button(/Ayer$/)).toBeTruthy();
  expect(alerts()).toEqual([]);
});

test("con la fecha corregida se guarda", async () => {
  const api = await openMissingPurchase();
  api.failNext(monthClosed);
  await tap("Guardar");
  await screen.findByRole("alert");
  await tap(/Hoy$/);
  await tap("Ayer");

  await tap("Guardar");

  expect(await screen.findByText("Comida, $100 guardado")).toBeTruthy();
});
