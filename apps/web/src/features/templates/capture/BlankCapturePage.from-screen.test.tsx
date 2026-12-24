import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { button, tap, title, typeAmount, typedAmount } from "@/test/actions";
import type { BlankCaptureState } from "../template-paths.ts";
import { openBlankFrom, typeDate } from "../test/capture-page.ts";
import { CASH, NOON, TODAY } from "../test/december-templates.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

/** Lo que falta en una tarjeta con su corte tres días antes de hoy. */
const MISSING: BlankCaptureState["start"] = {
  type: "expense",
  cents: 18_000,
  accountId: CASH,
  returnTo: "/cuentas",
  cutoff: { date: "2026-12-19", note: "Entraría en el siguiente corte." },
};

test("abre con el tipo, el monto y la cuenta que ya se saben", async () => {
  await openBlankFrom("/cuentas", MISSING);

  expect(await typedAmount()).toBe("$180");
  expect(await button("Gasto")).toBeTruthy();
  expect(await button(/Efectivo/)).toBeTruthy();
});

test("al guardar regresa a la pantalla de la que se vino", async () => {
  const { router, bodies } = await openBlankFrom("/cuentas", MISSING);
  await tap("Categoría");
  await tap("Comida");

  await tap("Guardar");

  expect(await screen.findByText("Comida, $180 guardado")).toBeTruthy();
  expect(router.state.location.pathname).toBe("/cuentas");
  expect(bodies("record")).toEqual([
    expect.objectContaining({ type: "expense", cents: 18_000, accountId: CASH, date: TODAY }),
  ]);
});

test("lo guardado se deshace desde esa pantalla", async () => {
  const { bodies } = await openBlankFrom("/cuentas", MISSING);
  await tap("Categoría");
  await tap("Comida");
  await tap("Guardar");

  await tap("Deshacer");

  await waitFor(() => expect(bodies("unrecord")).toHaveLength(1));
  expect(bodies("unrecord")).toEqual([{ id: bodies("record")[0]?.id }]);
});

test.each([
  ["income", "Elige la categoría", "Sueldo"],
  ["transfer", "Elige a dónde va", "Efectivo"],
] as const)(
  "con solo el tipo («%s») abre sin monto, y al guardar regresa",
  async (type, missing, choice) => {
    const { router, bodies } = await openBlankFrom("/movimientos", {
      type,
      returnTo: "/movimientos",
    });
    const opening = await typedAmount();
    await typeAmount("20");
    await tap(missing);
    await tap(choice);

    await tap("Guardar");

    await waitFor(() => expect(router.state.location.pathname).toBe("/movimientos"));
    expect(opening).toBe("$0");
    expect(bodies("record")).toEqual([
      expect.objectContaining({ type, cents: 2_000, date: TODAY }),
    ]);
  },
);

test("avisa si la fecha cae después del límite", async () => {
  await openBlankFrom("/cuentas", MISSING);

  expect(await screen.findByText("Entraría en el siguiente corte.")).toBeTruthy();
});

test("en la fecha límite ya no avisa", async () => {
  await openBlankFrom("/cuentas", MISSING);
  await tap("Fecha: Hoy");
  await typeDate("2026-12-19");

  await tap("Listo");

  expect(await button(/19 dic/)).toBeTruthy();
  expect(screen.queryByText("Entraría en el siguiente corte.")).toBeNull();
});

test("volver sin guardar regresa a esa pantalla", async () => {
  const { router } = await openBlankFrom("/cuentas", MISSING);

  await tap("Volver");

  expect(await title("Cuentas")).toBeTruthy();
  expect(router.state.location.pathname).toBe("/cuentas");
});
