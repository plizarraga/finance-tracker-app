import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { follow, tap, title, typeAmount, typedAmount } from "@/test/actions";
import { openCard } from "../test/card-page.ts";
import { CARD, NOON, TODAY } from "../test/december-card.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

test("pregunta por el nuevo y dice cuál es el de hoy", async () => {
  openCard();

  await follow(/^Disponible/);

  expect(await title("¿Cuál es tu nuevo límite?")).toBeTruthy();
  expect(await screen.findByText("Hoy es de $50,000.00")).toBeTruthy();
});

test("se guarda con la fecha de hoy y vuelve a la tarjeta", async () => {
  const { bodies } = openCard();
  await follow(/^Disponible/);
  await typeAmount("60000");

  await tap("Guardar");

  expect(await title("Azul")).toBeTruthy();
  expect(bodies("limit")).toEqual([{ cents: 6_000_000 }]);
});

test("sin monto no guarda", async () => {
  const { requests } = openCard();
  await follow(/^Disponible/);

  await tap("Guardar");

  expect(await typedAmount()).toBe("$0");
  expect(requests).not.toContain(`PUT /cards/${CARD}/limits/${TODAY}`);
});

test("al guardarlo se piden otra vez la tarjeta y los saldos", async () => {
  const { requests } = openCard();
  await follow(/^Disponible/);
  await typeAmount("60000");
  requests.length = 0;

  await tap("Guardar");

  await waitFor(() =>
    expect(requests).toEqual(
      expect.arrayContaining([`/cards/${CARD}?today=${TODAY}`, `/accounts?today=${TODAY}`]),
    ),
  );
});
