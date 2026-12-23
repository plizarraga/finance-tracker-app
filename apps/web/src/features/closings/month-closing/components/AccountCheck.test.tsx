import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { makeMovement } from "@/features/movements/test/movement.factory";
import { openApp } from "@/test/open-app";
import { fail } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { closingApi } from "../../test/closing-api.ts";
import {
  answer,
  answered,
  button,
  CARD,
  CASH,
  endClosingDay,
  NOMINA,
  onPhone,
  PAGE,
  pageOf,
  reconciled,
  startClosingDay,
  tap,
} from "../../test/closing-page.ts";

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], updateServiceWorker: () => {} }),
}));

beforeEach(startClosingDay);
afterEach(endClosingDay);

const YESTERDAY = "2026-12-31";

test("en la tarjeta se pregunta el crédito disponible", async () => {
  const api = closingApi({ accounts: [CARD] });
  openApp(PAGE);

  await answer("¿Cuánto crédito disponible tienes hoy en Azul?", "50000");

  expect(await screen.findByText("Cuadra al centavo")).toBeTruthy();
  expect(api.bodies("check")).toEqual([
    { accountId: CARD.id, answeredCents: 5_000_000, pendingIds: [] },
  ]);
});

test("una tarjeta sin límite lleva a capturarlo", async () => {
  closingApi({ accounts: [CARD], limitCents: null });
  const router = openApp(PAGE);

  await tap("Capturar el límite");

  await waitFor(() =>
    expect(router.state.location.pathname).toBe(`/cuentas/tarjetas/${CARD.id}/limite`),
  );
});

test("si no se sabe el límite de la tarjeta no pregunta el disponible", async () => {
  const api = closingApi({ accounts: [CARD], limitCents: null });
  api.failNext("card", () => fail());

  openApp(PAGE);
  await button("Reintentar");

  expect(screen.queryByRole("textbox")).toBeNull();
});

test("si no se supo el límite de la tarjeta, se puede reintentar", async () => {
  const api = closingApi({ accounts: [CARD], limitCents: null });
  api.failNext("card", () => fail());
  openApp(PAGE);

  await tap("Reintentar");

  expect(await screen.findByRole("heading", { name: "Falta el límite de Azul" })).toBeTruthy();
});

test("al pasar a una tarjeta sin límite, el foco va a lo que falta", async () => {
  closingApi({ accounts: [NOMINA, CARD], limitCents: null });
  openApp(PAGE);

  await tap("Azul");

  const heading = await screen.findByRole("heading", { name: "Falta el límite de Azul" });
  expect(document.activeElement).toBe(heading);
});

test("un texto que no es un monto se dice en el campo y no se manda", async () => {
  const api = closingApi({ accounts: [NOMINA] });
  openApp(PAGE);

  await answer("¿Cuánto hay hoy en Nómina?", "mil");

  expect(await screen.findByText("Escribe una cantidad, como 1,250.50.")).toBeTruthy();
  expect(api.bodies("check")).toEqual([]);
});

test.each([
  ["en negativo", "-150.50", -15_050, "Faltan $10,150.50 por registrar"],
  ["en cero", "0", 0, "Faltan $10,000.00 por registrar"],
])("acepta que la cuenta esté %s", async (_, typed, answeredCents, difference) => {
  const api = closingApi({ accounts: [NOMINA] });
  openApp(PAGE);

  await answer("¿Cuánto hay hoy en Nómina?", typed);

  expect(await screen.findByText(difference)).toBeTruthy();
  expect(api.bodies("check")[0]).toMatchObject({ answeredCents });
});

test("en el teléfono se responde con el teclado de la app", async () => {
  onPhone();
  const api = closingApi({ accounts: [CASH] });
  openApp(PAGE);

  await tap("4");
  await tap("8");
  await tap("0");
  await tap("Comprobar");

  expect(await screen.findByText("Faltan $20.00 por registrar")).toBeTruthy();
  expect(api.bodies("check")[0]).toMatchObject({ answeredCents: 48_000 });
});

test("en el teléfono, mientras compara dice lo mismo que en la computadora", async () => {
  onPhone();
  const api = closingApi({ accounts: [CASH] });
  api.failNext("check", () => new Promise<Response>(() => {}));
  openApp(PAGE);

  await tap("5");
  await tap("Comprobar");

  expect(await button("Comprobando…")).toBeTruthy();
});

test("un doble toque en Comprobar responde una sola vez", async () => {
  onPhone();
  const api = closingApi({ accounts: [CASH] });
  openApp(PAGE);
  await tap("5");

  await userEvent.setup({ delay: null }).dblClick(await button("Comprobar"));

  expect(await screen.findByText("Faltan $495.00 por registrar")).toBeTruthy();
  expect(api.bodies("check")).toHaveLength(1);
});

test("lo que rechaza la API queda ligado al campo", async () => {
  const api = closingApi({ accounts: [NOMINA] });
  api.failNext("check", () => fail(409, "Diciembre ya está cerrado."));
  openApp(PAGE);

  await answer("¿Cuánto hay hoy en Nómina?", "10");

  const alert = await screen.findByRole("alert");
  const field = screen.getByRole("textbox", { name: "¿Cuánto hay hoy en Nómina?" });
  expect(alert.textContent).toBe("Diciembre ya está cerrado.");
  expect(field.getAttribute("aria-describedby")).toBe(alert.id);
});

describe("lo que cuadró y después cambió", () => {
  /** Un gasto en efectivo registrado después de cuadrar. */
  const COFFEE = makeMovement({ id: testId(4), name: "Café", cents: 5_700, accountId: CASH.id });
  const changedAfter = (date?: string) =>
    closingApi({
      accounts: [CASH],
      answers: { [CASH.id]: reconciled(50_000, date) },
      movements: [COFFEE],
    });

  test.each([
    ["el mismo día", undefined, "Cuadraba con $500.00, pero después hubo cambios."],
    [
      "otro día",
      YESTERDAY,
      "El 31 de diciembre de 2026 cuadraba con $500.00, pero después hubo cambios.",
    ],
  ])("%s, vuelve a preguntar desde cero y dice por qué", async (_when, date, why) => {
    const api = changedAfter(date);

    openApp(PAGE);

    const field = await screen.findByRole("textbox", { name: "¿Cuánto efectivo tienes hoy?" });
    expect(field).toHaveProperty("value", "");
    expect(screen.getByText(`${why} Escribe cuánto hay hoy.`)).toBeTruthy();
    expect(api.bodies("check")).toEqual([]);
  });

  test("no ofrece ajustes", async () => {
    changedAfter();

    openApp(PAGE);
    await screen.findByText(/^Cuadraba con/);

    expect(screen.queryByRole("button", { name: /ajuste/ })).toBeNull();
  });

  test("con lo que hay hoy, cuadra", async () => {
    changedAfter();
    openApp(PAGE);

    await answer("¿Cuánto efectivo tienes hoy?", "443");

    expect(await screen.findByText("Cuadra al centavo")).toBeTruthy();
  });
});

test("otro monto el mismo día que ya había cuadrado sí enseña la diferencia", async () => {
  closingApi({ accounts: [CASH], answers: { [CASH.id]: reconciled(50_000) } });
  openApp(pageOf(CASH.id));

  await answer("¿Cuánto efectivo tienes hoy?", "480");

  expect(await screen.findByText("Faltan $20.00 por registrar")).toBeTruthy();
  expect(await button("No lo encuentro: registrar un ajuste de $20.00")).toBeTruthy();
});

test("lo que cuadró otro día sigue cuadrando y dice con qué día", async () => {
  const api = closingApi({
    accounts: [NOMINA],
    answers: { [NOMINA.id]: reconciled(1_000_000, YESTERDAY) },
  });

  openApp(pageOf(NOMINA.id));

  expect(await screen.findByText("Con lo que había el 31 de diciembre de 2026.")).toBeTruthy();
  expect(await button("Cerrar diciembre")).toBeTruthy();
  expect(api.bodies("check")).toEqual([]);
});

test.each([
  ["sigue sin coincidir", 900_000, "$9,000.00"],
  ["ahora coincide", 1_000_000, "$10,000.00"],
])("lo que no cuadró otro día y %s vuelve a preguntar cuánto hay hoy", async (_, cents, amount) => {
  closingApi({ accounts: [NOMINA], answers: { [NOMINA.id]: answered(cents, YESTERDAY) } });

  openApp(pageOf(NOMINA.id));

  const why = `El 31 de diciembre de 2026 respondiste ${amount} y en ese momento no cuadraba. Escribe cuánto hay hoy.`;
  expect(await screen.findByText(why)).toBeTruthy();
  expect(screen.queryByText(/por registrar|Cuadra al centavo/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Cerrar diciembre" })).toBeNull();
});
