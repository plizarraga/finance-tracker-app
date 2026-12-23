import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { buildMovement } from "@/features/movements/test/movement.factory";
import { button, follow, tap, tapInSheet, typeAmount } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { held, offline } from "@/test/stub-api";
import { openBlank, openBlankFrom } from "../test/capture-page.ts";
import { CASH, CHECKING, NOON } from "../test/december-templates.ts";
import { templateApi } from "../test/template-api.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

const LAST_TYPES = ["expense", "income", "transfer"].map(
  (type) => `/movements?type=${type}&limit=1`,
);

test.each([
  ["/registrar", LAST_TYPES],
  ["/movimientos", LAST_TYPES],
  ["/cuentas", LAST_TYPES.slice(2)],
])("desde %s ya se piden las cuentas que se van a proponer", async (path, expected) => {
  const { requests } = templateApi();

  openApp(path);

  await waitFor(() => expect(requests).toEqual(expect.arrayContaining(expected)));
});

test("al entrar desde Registrar la cuenta ya está, aunque la red tarde", async () => {
  const cash = buildMovement({ accountId: CASH });
  const slow = held(cash);
  let asked = 0;
  // Solo la primera contesta: si al entrar se pidiera otra vez, no llegaría.
  templateApi({ last: { expense: () => (asked++ === 0 ? cash : slow.respond()) } });
  openApp("/registrar");
  await waitFor(() => expect(asked).toBe(1));

  await follow("Gasto");

  expect(await button("Cuenta: Efectivo")).toBeTruthy();
});

test("mientras no llega no propone ninguna, y se puede elegir otra", async () => {
  const slow = held(buildMovement({ accountId: CASH }));
  await openBlank({ last: { expense: slow.respond } });

  await tap("Cuenta");
  await tap("Nómina");
  await slow.release();

  expect(await button("Cuenta: Nómina")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Cuenta: Efectivo" })).toBeNull();
});

test("el destino que ya se eligió no se quita al llegar la cuenta propuesta", async () => {
  const slow = held(buildMovement({ type: "transfer", accountId: CASH }));
  await openBlank({ last: { transfer: slow.respond } });
  await tap("Gasto");
  await tap("Transferencia");
  await tap("A dónde va");
  await tapInSheet("¿A dónde va?", "Efectivo");

  await slow.release();
  await typeAmount("5");

  expect(await button("A dónde va: Efectivo")).toBeTruthy();
  expect(await button("Elige la cuenta")).toBeTruthy();
});

test("la cuenta que ya se propuso no cambia aunque llegue otro movimiento", async () => {
  const last = { expense: buildMovement({ accountId: CASH }) };
  const { requests, answerNext } = await openBlank({ last });
  await button("Cuenta: Efectivo");
  await typeAmount("5");
  await tap("Elige la categoría");
  await tap("Comida");
  last.expense = buildMovement({ accountId: CHECKING });
  const before = requests.length;
  // Al fallar también se actualiza todo, con el formulario a la vista.
  answerNext("record", () =>
    Response.json({ error: { code: "month_closed", message: "Cerrado." } }, { status: 422 }),
  );

  await tap("Guardar");

  await waitFor(() => expect(requests.slice(before)).toContain(LAST_TYPES[0]));
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(await button("Cuenta: Efectivo")).toBeTruthy();
});

test("después de guardar espera la nueva, sin enseñar la de antes", async () => {
  const slow = held(buildMovement({ accountId: CASH }));
  const last: Record<string, ReturnType<typeof buildMovement> | (() => unknown)> = {
    expense: buildMovement({ accountId: CHECKING }),
  };
  await openBlank({ last });
  await button("Cuenta: Nómina");
  await tap("Cuenta: Nómina");
  await tap("Efectivo");
  await typeAmount("5");
  await tap("Elige la categoría");
  await tap("Comida");
  last.expense = slow.respond;
  await tap("Guardar");
  await tap("Listo");

  await follow("Gasto");
  const empty = await button("Cuenta");
  await slow.release();

  expect(empty).toBeTruthy();
  expect(await button("Cuenta: Efectivo")).toBeTruthy();
});

test("si no llega por falta de red, propone la primera activa", async () => {
  await openBlank({ last: { expense: () => offline() } });

  expect(await button("Cuenta: Nómina")).toBeTruthy();
});

test("sin red, después de haberla pedido, propone la última que se supo", async () => {
  const api = await openBlankFrom("/registrar", { type: "expense" });
  await button("Cuenta: Nómina");
  api.disconnect();

  await tap("Volver");
  await follow("Gasto");

  expect(await button("Cuenta: Nómina")).toBeTruthy();
});
