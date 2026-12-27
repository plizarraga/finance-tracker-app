import { act, screen, waitFor } from "@testing-library/react";
import type { CardStatement } from "contract";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { link, tap, title } from "@/test/actions";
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

  expect(await screen.findByText("$4,000.00", { selector: "p" })).toBeTruthy();
  expect(
    screen.getByText("Paga a más tardar el 31 de diciembre para no generar intereses"),
  ).toBeTruthy();
  expect(await link("Ya la pagué")).toBeTruthy();
});

/** Cuadrado en $4,339.00, con un pago mínimo de $420.00 y eso ya pagado. */
const withMinimum = (paidCents: number) => ({
  ...BALANCED,
  paidCents,
  remainingCents: 433_900 - paidCents,
  captured: buildCaptured({ bankCents: 433_900, minimumCents: 42_000 }),
});

/** Lo que pide el banco en `ASKS_MORE`, con un pago mínimo de $420.00. */
const ASKED_WITH_MINIMUM = buildCaptured({
  bankCents: 461_900,
  differenceCents: 10_000,
  minimumCents: 42_000,
});

test.each([
  ["cuadrado y sin pago mínimo", BALANCED, "Corte del 12 dic $4,339.00"],
  ["con pago mínimo", withMinimum(0), "Corte del 12 dicPago mínimo $420.00 $4,339.00"],
  [
    "con una parte del mínimo pagada",
    withMinimum(20_000),
    "Corte del 12 dicPagaste $200.00 · Faltan $220.00 del pago mínimo $4,139.00",
  ],
  ["con el mínimo cubierto", withMinimum(42_000), "Corte del 12 dicPagaste $420.00 $3,919.00"],
  ["pagado", PAID, "Corte del 12 dicPagaste $4,339.00 $0.00"],
  ["si el banco pide más", ASKS_MORE, "Corte del 12 dicEl banco pide $4,619.00 $4,519.00"],
  [
    "si no cuadra y ya se pagó algo",
    { ...ASKS_MORE, paidCents: 10_000, remainingCents: 451_900 },
    "Corte del 12 dicEl banco pide $4,619.00 · Pagaste $100.00 $4,419.00",
  ],
  [
    "con saldo a favor",
    { ...PAID, askedCents: -5_000, paidCents: 0, captured: buildCaptured({ bankCents: -5_000 }) },
    "Corte del 12 dicEl banco marca $50.00 a tu favor $0.00",
  ],
  [
    "con saldo a favor y lo que ya se pagó",
    {
      ...PAID,
      askedCents: 10_000,
      paidCents: 10_000,
      overpaidCents: 15_000,
      captured: buildCaptured({ bankCents: -5_000, differenceCents: -15_000 }),
    },
    "Corte del 12 dicEl banco marca $50.00 a tu favor · Pagaste $100.00 $0.00",
  ],
  [
    "en ceros y con lo que ya se pagó",
    {
      ...PAID,
      askedCents: 0,
      paidCents: 10_000,
      overpaidCents: 10_000,
      captured: buildCaptured({ bankCents: 0 }),
    },
    "Corte del 12 dicEl banco no pide nada · Pagaste $100.00 $0.00",
  ],
  [
    "si no cuadra y hay pago mínimo",
    { ...ASKS_MORE, captured: ASKED_WITH_MINIMUM },
    "Corte del 12 dicEl banco pide $4,619.00 · Pago mínimo $420.00 $4,519.00",
  ],
  [
    "si no cuadra y se pagó una parte del mínimo",
    {
      ...ASKS_MORE,
      paidCents: 10_000,
      remainingCents: 451_900,
      captured: ASKED_WITH_MINIMUM,
    },
    "Corte del 12 dicEl banco pide $4,619.00 · Pagaste $100.00 · Faltan $320.00 del pago mínimo $4,419.00",
  ],
])("la fila del corte, %s", async (_, currentStatement, text) => {
  openCard({ card: buildCard({ currentStatement }) });

  expect(await facts()).toContain(text);
});

test("lo pagado de más se descuenta del siguiente corte", async () => {
  openCard({
    card: buildCard({
      owedCents: 386_100,
      currentStatement: { ...PAID, paidCents: 438_900, overpaidCents: 5_000 },
    }),
  });

  expect(await facts()).toEqual(
    expect.arrayContaining([
      "Corte del 12 dicPagaste $4,389.00 $0.00",
      "Siguiente cortePaga a más tardar el 31 ene $3,861.00",
    ]),
  );
});

test.each([
  [
    "mañana",
    "2026-12-23",
    "Falta 1 día",
    "Paga a más tardar el 23 de diciembre para no generar intereses",
  ],
  ["hoy", "2026-12-22", "Último día", "Hoy es el último día para pagar sin generar intereses"],
  ["ayer", "2026-12-21", "Pasó 1 día", "La fecha límite era el 21 de diciembre"],
  ["hace tres días", "2026-12-19", "Pasaron 3 días", "La fecha límite era el 19 de diciembre"],
])("si la fecha límite es %s, lo dice", async (_, dueDate, status, text) => {
  openCard({
    card: buildCard({
      currentStatement: { ...BALANCED, captured: buildCaptured({ bankCents: 433_900, dueDate }) },
    }),
  });

  expect(await screen.findByText(status)).toBeTruthy();
  expect(screen.getByText(text)).toBeTruthy();
});

test("ya pagada lo dice, sin contar los días", async () => {
  openCard({ card: buildCard({ currentStatement: PAID }) });

  expect(await screen.findByText("Pagada")).toBeTruthy();
  expect(screen.queryByText(/^Faltan/)).toBeNull();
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

test.each([
  ["sin pagos", {}, "Es lo que registraste hasta el corte del 12 de diciembre"],
  [
    "con un pago parcial",
    { paidCents: 100_000, remainingCents: 351_900 },
    "Es lo que falta de lo que registraste hasta el corte del 12 de diciembre",
  ],
  [
    "con todo pagado",
    { paidCents: 451_900, remainingCents: 0 },
    "Ya pagaste lo que registraste hasta el corte del 12 de diciembre",
  ],
  [
    "sin nada registrado",
    { askedCents: 0, remainingCents: 0 },
    "No registraste nada que pagar hasta el corte del 12 de diciembre",
  ],
])("sin comparar y %s, lo dice y sigue ofreciendo compararlo", async (_, change, text) => {
  openCard({ card: buildCard({ currentStatement: buildStatement(change) }) });

  expect(await screen.findByText(text)).toBeTruthy();
  expect(await link("Comparar con «Azul»")).toBeTruthy();
});

describe("el monto principal es el mismo que en Cuentas", () => {
  test.each<[string, CardStatement, string]>([
    ["sin comparar", buildStatement(), "$4,519.00"],
    [
      "sin comparar y con un pago parcial",
      buildStatement({ paidCents: 100_000, remainingCents: 351_900 }),
      "$3,519.00",
    ],
    ["sin comparar y pagado", buildStatement({ paidCents: 451_900, remainingCents: 0 }), "$0.00"],
    [
      "sin comparar y a favor",
      buildStatement({ askedCents: -5_000, remainingCents: 0, overpaidCents: 5_000 }),
      "$0.00",
    ],
    ["por pagar", BALANCED, "$4,339.00"],
    [
      "por pagar y con un pago parcial",
      { ...BALANCED, paidCents: 33_900, remainingCents: 400_000 },
      "$4,000.00",
    ],
    ["pagado", PAID, "$0.00"],
    ["pagado de más", { ...PAID, paidCents: 438_900, overpaidCents: 5_000 }, "$0.00"],
    ["si el banco pide menos", ASKS_LESS, "$4,339.00"],
    ["si el banco pide más", ASKS_MORE, "$4,619.00"],
    [
      "si el banco no pide nada",
      { ...PAID, askedCents: 0, paidCents: 0, captured: buildCaptured({ bankCents: 0 }) },
      "$0.00",
    ],
  ])("%s", async (_, currentStatement, amount) => {
    const { router } = openCard({ card: buildCard({ currentStatement }) });
    await title("Azul");
    const [header] = await screen.findAllByText(/^\$[\d,.]+$/, { selector: "p" });
    const onCard = header?.textContent;

    await act(() => router.navigate("/cuentas"));

    const row = await link(/^Azul/);
    expect([onCard, /(\S+) Por pagar/.exec(row.textContent)?.[1]]).toEqual([amount, amount]);
  });
});
