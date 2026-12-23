import { screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { follow, link, tap, title, typeAmount } from "@/test/actions";
import { openCapture, openCard } from "../test/card-page.ts";
import { buildCard } from "../test/card.factory.ts";
import { ASKS_LESS, BALANCED, NOON, PAGE, TAXI } from "../test/december-card.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

/** Se llega como en la vida real: al capturar un monto menor que lo registrado. */
async function openPurchases() {
  const opened = await openCapture({ statementAfter: ASKS_LESS });
  await typeAmount("4339");
  await tap("Guardar");
  await title("Azul pide $180.00 menos");
  return opened;
}

test("al guardar un monto menor pregunta qué compra seguía en proceso y cuándo se paga", async () => {
  await openPurchases();

  expect(screen.getByText(/¿Qué compra seguía en proceso.* se paga en enero/)).toBeTruthy();
});

test("propone la compra que da la diferencia", async () => {
  await openPurchases();

  expect(screen.getByRole("button", { name: /Taxi/, pressed: true })).toBeTruthy();
  expect(screen.getByText("Con esto cuadra al centavo")).toBeTruthy();
});

test("si lo elegido se pasa, dice por cuánto", async () => {
  await openPurchases();

  await tap(/Comida corrida/);

  expect(await screen.findByText("Te pasas por $90.50")).toBeTruthy();
});

test("si a lo elegido le falta, dice cuánto y no pasa nada", async () => {
  const { bodies } = await openPurchases();
  await tap(/Comida corrida/);
  await tap(/Taxi/);

  await tap("Pasar al siguiente corte");

  expect(await screen.findByText("Faltan $89.50")).toBeTruthy();
  expect(bodies("move")).toEqual([]);
});

test("cuando cuadra, pasa solo lo elegido y vuelve a la tarjeta", async () => {
  const { router, bodies, saveNextAs } = await openPurchases();
  await tap(/Comida corrida/);
  await tap(/Comida corrida/);
  saveNextAs(BALANCED);

  await tap("Pasar al siguiente corte");

  expect(await link("Ya la pagué")).toBeTruthy();
  expect(router.state.location.pathname).toBe(PAGE);
  expect(bodies("move")).toEqual([{ movementIds: [TAXI.id], to: "next" }]);
});

test("«No es ninguna» vuelve con la diferencia a la vista y no mueve nada", async () => {
  const { bodies } = openCard({ card: buildCard({ currentStatement: ASKS_LESS }) });
  await follow("Buscar la compra en proceso");

  await tap("No es ninguna");

  expect(
    await screen.findByText(
      "Pide $180.00 menos de lo que registraste hasta el corte del 12 de diciembre",
    ),
  ).toBeTruthy();
  expect(bodies("move")).toEqual([]);
});
