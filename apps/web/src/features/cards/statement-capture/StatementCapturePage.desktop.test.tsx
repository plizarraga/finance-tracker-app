import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { follow, tap, title } from "@/test/actions";
import { fill, valueOf } from "@/test/fields";
import { onDesktop } from "@/test/viewport";
import type { CardApiOptions } from "../test/card-api.ts";
import { openCard } from "../test/card-page.ts";
import { buildCard, buildStatement } from "../test/card.factory.ts";
import { ASKS_LESS, NOON } from "../test/december-card.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON });
  onDesktop();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function openCapture(options?: CardApiOptions) {
  const opened = openCard(options);
  await follow("Comparar con «Azul»");
  await title("Corte de «Azul»");
  return opened;
}

test("la fecha límite es una fila y se guarda con el monto", async () => {
  const { bodies } = await openCapture();
  expect(await screen.findByRole("button", { name: /^Fecha límite: / })).toBeTruthy();

  await fill("Monto", "4519");
  await tap("Guardar");

  await waitFor(() =>
    expect(bodies("capture")).toEqual([expect.objectContaining({ bankCents: 451_900 })]),
  );
});

test("un saldo a favor se marca en su fila y se lee con signo", async () => {
  const { bodies } = await openCapture({
    card: buildCard({
      currentStatement: buildStatement({ askedCents: -5_000, remainingCents: 0 }),
    }),
  });
  await fill("Monto", "50");

  await userEvent.click(await screen.findByRole("switch", { name: "Es saldo a mi favor" }));

  expect(await valueOf("Monto")).toBe("−$50.00");
  await tap("Guardar");
  await waitFor(() =>
    expect(bodies("capture")).toEqual([expect.objectContaining({ bankCents: -5_000 })]),
  );
});

test("si el banco pide menos, las compras en proceso siguen con el mismo encabezado", async () => {
  await openCapture({ statementAfter: ASKS_LESS });
  await fill("Monto", "4339");

  await tap("Guardar");

  expect(await title("Compras en proceso")).toBeTruthy();
  expect(
    screen.getByText(/^«Azul» pide \$180\.00 menos\. ¿Qué compra seguía en proceso/),
  ).toBeTruthy();
});
