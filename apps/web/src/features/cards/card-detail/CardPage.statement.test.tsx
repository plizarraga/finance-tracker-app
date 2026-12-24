import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { button, link, tap } from "@/test/actions";
import { facts, openCard } from "../test/card-page.ts";
import { buildCaptured, buildCard, buildStatement } from "../test/card.factory.ts";
import { ASKS_LESS, ASKS_MORE, BALANCED, NOON, PAID, TAXI } from "../test/december-card.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

test("cuadrada y con un pago parcial, dice cuánto falta, hasta cuándo y ofrece pagar", async () => {
  openCard({
    card: buildCard({
      currentStatement: { ...BALANCED, paidCents: 33_900, remainingCents: 400_000 },
    }),
  });

  expect(await screen.findByText("$4,000.00")).toBeTruthy();
  expect(
    screen.getByText("Paga a más tardar el 31 de diciembre para no generar intereses"),
  ).toBeTruthy();
  expect(await link("Ya la pagué")).toBeTruthy();
});

test("debajo dice lo que pide el banco y lo que ya se pagó", async () => {
  openCard({
    card: buildCard({
      currentStatement: { ...BALANCED, paidCents: 33_900, remainingCents: 400_000 },
    }),
  });

  expect(await button("Volver")).toBeTruthy();
  expect(await facts()).toEqual(
    expect.arrayContaining(["Lo que pide el banco $4,339.00", "Ya pagaste $339.00"]),
  );
});

test.each([
  ["pagada", {}, "Ya pagaste el corte del 12 de diciembre"],
  [
    "pagada de más",
    { paidCents: 438_900, overpaidCents: 5_000 },
    "Pagaste $50.00 de más. Cuentan para el siguiente corte.",
  ],
  [
    "en ceros",
    { askedCents: 0, paidCents: 0, captured: buildCaptured({ bankCents: 0 }) },
    "No hay nada que pagar del corte del 12 de diciembre",
  ],
])("%s no pide pagar", async (_, change, text) => {
  openCard({ card: buildCard({ currentStatement: { ...PAID, ...change } }) });

  expect(await screen.findByText(text)).toBeTruthy();
  expect(screen.getAllByText("$0.00")).not.toHaveLength(0);
  expect(screen.queryByRole("link", { name: "Ya la pagué" })).toBeNull();
});

test.each([
  [
    "de menos",
    { askedCents: 30_000, captured: buildCaptured({ bankCents: 0, differenceCents: -30_000 }) },
  ],
  [
    "a favor",
    { askedCents: 0, captured: buildCaptured({ bankCents: -5_000, differenceCents: -5_000 }) },
  ],
])("en $0 y sin pagos no dice que ya se pagó, aunque pida %s", async (_, change) => {
  openCard({
    card: buildCard({ currentStatement: buildStatement({ remainingCents: 0, ...change }) }),
  });

  expect(
    await screen.findByText("No hay nada que pagar del corte del 12 de diciembre"),
  ).toBeTruthy();
  expect(screen.queryByText(/^Ya pagaste/)).toBeNull();
});

test("si el banco pide menos dice cuánto y ofrece buscar la compra", async () => {
  openCard({ card: buildCard({ currentStatement: ASKS_LESS }) });

  expect(
    await screen.findByText(
      "Pide $180.00 menos de lo que registraste hasta el corte del 12 de diciembre",
    ),
  ).toBeTruthy();
  expect(await link("Buscar la compra en proceso")).toBeTruthy();
});

test("si el banco pide menos y no hay candidatas, no manda a buscarlas", async () => {
  openCard({
    card: buildCard({
      currentStatement: buildStatement({
        remainingCents: 433_900,
        captured: buildCaptured({ bankCents: 433_900, differenceCents: -18_000 }),
      }),
    }),
  });

  expect(await screen.findByText(/No hay compras cerca del corte/)).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Buscar la compra en proceso" })).toBeNull();
});

test("si el banco pide más dice cuánto y ofrece agregar la que falta", async () => {
  openCard({ card: buildCard({ currentStatement: ASKS_MORE }) });

  expect(await screen.findByText(/Pide \$100.00 más/)).toBeTruthy();
  expect(await link("Registrar la que falta")).toBeTruthy();
});

test("una compra pasada se regresa a su corte", async () => {
  const api = openCard({
    card: buildCard({ currentStatement: { ...BALANCED, movedPurchases: [TAXI] } }),
    statementAfter: ASKS_LESS,
  });

  await tap("Regresar Taxi a este corte");

  expect(await screen.findByText("«Taxi» volvió a este corte")).toBeTruthy();
  expect(await screen.findByText(/Pide \$180.00 menos/)).toBeTruthy();
  expect(api.bodies("move")).toEqual([{ movementIds: [TAXI.id], to: "own" }]);
});

test("«Deshacer» vuelve a pasar la compra al siguiente corte", async () => {
  const api = openCard({
    card: buildCard({ currentStatement: { ...BALANCED, movedPurchases: [TAXI] } }),
    statementAfter: ASKS_LESS,
  });
  await tap("Regresar Taxi a este corte");

  await tap("Deshacer");

  await waitFor(() =>
    expect(api.bodies("move")).toEqual([
      { movementIds: [TAXI.id], to: "own" },
      { movementIds: [TAXI.id], to: "next" },
    ]),
  );
});
