import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { makeAccount, makeMovement } from "@/features/movements/test/movement.factory";
import { openApp } from "@/test/open-app";
import { fail } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { closingApi, INCOME_CATEGORY } from "../test/closing-api.ts";
import {
  duplicateHint,
  inTransitHint,
  otherAccountHint,
  yieldHint,
} from "../test/closing.factory.ts";

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], updateServiceWorker: () => {} }),
}));

const NOMINA = makeAccount(testId(101), "Nómina", { openingCents: 1_000_000 });
const CASH = makeAccount(testId(102), "Efectivo", { kind: "cash", openingCents: 50_000 });
const CARD = makeAccount(testId(103), "Azul", { kind: "credit" });
const FOOD = testId(201);
const PAGE = "/cuentas/cierre/2026-12";
const pageOf = (accountId: string) => `${PAGE}?cuenta=${accountId}`;
const LUNCH = makeMovement({
  id: testId(1),
  name: "Comida corrida",
  cents: 9_050,
  categoryId: FOOD,
});
const TAXI = makeMovement({
  id: testId(2),
  name: "Taxi",
  cents: 18_000,
  date: "2026-12-12",
  categoryId: FOOD,
});

/** El ancho de la computadora: el monto se escribe en un campo. */
const onDesktop = () =>
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T12:00:00") });
  onDesktop();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const button = (name: string | RegExp) => screen.findByRole("button", { name });
const tap = async (name: string | RegExp) => {
  await waitFor(async () => expect(await button(name)).toHaveProperty("disabled", false));
  await userEvent.click(await button(name));
};
const answer = async (question: string, text: string) => {
  const field = await screen.findByRole("textbox", { name: question });
  await userEvent.clear(field);
  await userEvent.type(field, `${text}{Enter}`);
};
const answered = (answeredCents: number, answeredDate = "2027-01-01") => ({
  answeredCents,
  answeredDate,
});

test("abre en la primera cuenta que falta y pone el foco en su monto", async () => {
  closingApi({ accounts: [NOMINA, CASH], answers: { [NOMINA.id]: answered(1_000_000) } });
  openApp(PAGE);
  const field = await screen.findByRole("textbox", { name: "¿Cuánto efectivo tienes hoy?" });
  expect(document.activeElement).toBe(field);
});

test("cuadrar una cuenta lleva a la siguiente y, con todas, se cierra el mes", async () => {
  const api = closingApi({ accounts: [NOMINA, CASH] });
  openApp(PAGE);
  await answer("¿Cuánto hay hoy en Nómina?", "10,000");
  await screen.findByText("Cuadra al centavo");
  await tap("Seguir con Efectivo");
  await answer("¿Cuánto efectivo tienes hoy?", "500");
  await tap("Cerrar diciembre");
  await screen.findByRole("heading", { name: "Diciembre quedó cerrado" });
  expect(screen.getByText("Tus 2 cuentas cuadran con el banco y el efectivo.")).toBeTruthy();
  expect(api.bodies("close")).toEqual([{ today: "2027-01-01" }]);
});

test("en la tarjeta se pregunta el crédito disponible", async () => {
  const api = closingApi({ accounts: [CARD] });
  openApp(PAGE);
  await answer("¿Cuánto crédito disponible tienes hoy en Azul?", "50000");
  await screen.findByText("Cuadra al centavo");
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

test("un texto que no es un monto se dice en el campo y no se manda", async () => {
  const api = closingApi({ accounts: [NOMINA] });
  openApp(PAGE);
  await answer("¿Cuánto hay hoy en Nómina?", "mil");
  await screen.findByText("Escribe una cantidad, como 1,250.50.");
  expect(api.bodies("check")).toEqual([]);
});

test("acepta que la cuenta esté en cero o en negativo", async () => {
  const api = closingApi({ accounts: [NOMINA] });
  openApp(PAGE);
  await answer("¿Cuánto hay hoy en Nómina?", "-150.50");
  await screen.findByText("Faltan $10,150.50 por registrar");
  await answer("¿Cuánto hay hoy en Nómina?", "0");
  await screen.findByText("Faltan $10,000.00 por registrar");
  expect(api.bodies("check").map(({ answeredCents }) => answeredCents)).toEqual([-15_050, 0]);
});

test("en el teléfono se responde con el teclado de la app", async () => {
  vi.stubGlobal("matchMedia", undefined);
  const api = closingApi({ accounts: [CASH] });
  openApp(PAGE);
  for (const key of ["4", "8", "0"]) await tap(key);
  await tap("Comprobar");
  await screen.findByText("Faltan $20.00 por registrar");
  expect(api.bodies("check")[0]).toMatchObject({ answeredCents: 48_000 });
});

test("en el teléfono las cuentas se eligen en una hoja", async () => {
  vi.stubGlobal("matchMedia", undefined);
  closingApi({ accounts: [NOMINA, CASH] });
  openApp(PAGE);
  await tap("0 de 2 cuentas cuadran");
  const sheet = await screen.findByRole("dialog", { name: "Cuentas" });
  await userEvent.click(within(sheet).getByRole("button", { name: "Efectivo" }));
  await screen.findByRole("heading", { name: "¿Cuánto efectivo tienes hoy?" });
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("borrar un duplicado vuelve a comprobar sin preguntar otra vez, y se puede deshacer", async () => {
  const twin = { ...TAXI, id: testId(3) };
  const api = closingApi({
    accounts: [NOMINA],
    movements: [TAXI, twin],
    hints: { [NOMINA.id]: [duplicateHint(TAXI, twin)] },
  });
  openApp(PAGE);
  await answer("¿Cuánto hay hoy en Nómina?", "9820");
  await tap("Sí, borrar uno");
  await screen.findByText("Cuadra al centavo");
  expect(api.bodies("delete")).toEqual([twin.id]);
  await tap("Deshacer");
  await screen.findByText("Hay $180.00 más de lo registrado");
});

test("cambiar un movimiento de cuenta se confirma antes", async () => {
  const api = closingApi({
    accounts: [NOMINA, CASH],
    movements: [{ ...LUNCH, accountId: CASH.id }],
    hints: { [NOMINA.id]: [otherAccountHint({ ...LUNCH, accountId: CASH.id }, NOMINA.id)] },
  });
  openApp(PAGE);
  await answer("¿Cuánto hay hoy en Nómina?", "9909.50");
  await screen.findByText("¿Pagaste Comida corrida con Nómina?");
  expect(api.bodies("edit")).toEqual([]);
  await tap("Sí, cambiar a Nómina");
  await screen.findByText("Cuadra al centavo");
  expect(api.bodies("edit")).toMatchObject([{ accountId: NOMINA.id }]);
});

test("un movimiento que aún no aparece deja de contar, y vuelve a contar cuando aparece", async () => {
  closingApi({
    accounts: [NOMINA],
    movements: [LUNCH],
    hints: { [NOMINA.id]: [inTransitHint(LUNCH)] },
  });
  openApp(PAGE);
  await answer("¿Cuánto hay hoy en Nómina?", "10000");
  await tap("Todavía no aparece");
  await screen.findByText("Cuadra al centavo");
  await tap("Ya aparece: Comida corrida");
  await screen.findByText("Hay $90.50 más de lo registrado");
});

test("«No es ese» pasa a la siguiente pista y después deja solo la lista", async () => {
  closingApi({
    accounts: [NOMINA],
    movements: [LUNCH, TAXI],
    hints: { [NOMINA.id]: [inTransitHint(LUNCH), inTransitHint(TAXI)] },
  });
  openApp(PAGE);
  await answer("¿Cuánto hay hoy en Nómina?", "9000");
  await screen.findByText("¿Comida corrida todavía no aparece en Nómina?");
  await tap("No es ese");
  await screen.findByText("¿Taxi todavía no aparece en Nómina?");
  await tap("No es ese");
  expect(screen.queryByRole("region", { name: "Una pista" })).toBeNull();
});

test("reintentar un rendimiento que quedó sin respuesta lo manda con el mismo id", async () => {
  const api = closingApi({
    accounts: [NOMINA],
    hints: {
      [NOMINA.id]: [yieldHint({ cents: 7_512, accountId: NOMINA.id, categoryId: INCOME_CATEGORY })],
    },
  });
  api.failNext("create", () => fail(503));
  openApp(PAGE);
  await answer("¿Cuánto hay hoy en Nómina?", "10075.12");
  await tap("Registrar rendimiento de $75.12");
  await tap("Reintentar");
  await screen.findByText("Cuadra al centavo");
  const ids = api.bodies("create").map(({ id }) => id);
  expect(ids).toHaveLength(2);
  expect(new Set(ids).size).toBe(1);
});

test("un rendimiento sin categoría la pregunta antes de registrarse", async () => {
  const api = closingApi({
    accounts: [NOMINA],
    hints: { [NOMINA.id]: [yieldHint({ cents: 7_512, accountId: NOMINA.id })] },
  });
  openApp(PAGE);
  await answer("¿Cuánto hay hoy en Nómina?", "10075.12");
  await tap("Registrar rendimiento de $75.12");
  await tap("Rendimientos");
  await screen.findByText("Cuadra al centavo");
  expect(api.bodies("create")).toMatchObject([{ type: "income", categoryId: INCOME_CATEGORY }]);
});

test("marcar en la lista solo ayuda a buscar: no manda nada", async () => {
  const api = closingApi({ accounts: [NOMINA], movements: [LUNCH, TAXI] });
  openApp(PAGE);
  await answer("¿Cuánto hay hoy en Nómina?", "9000");
  await tap(/Comida corrida/);
  const checks = api.bodies("check").length;
  await tap("Ver los que no marqué");
  expect(screen.queryByRole("button", { name: /12 .*Comida corrida/ })).toBeNull();
  expect(await button("Aún no aparece: Taxi")).toBeTruthy();
  expect(api.bodies("check")).toHaveLength(checks);
});

test("el efectivo no ofrece apartar lo que no aparece en un banco", async () => {
  closingApi({ accounts: [CASH], movements: [{ ...LUNCH, accountId: CASH.id }] });
  openApp(PAGE);
  await answer("¿Cuánto efectivo tienes hoy?", "300");
  await screen.findByText("Marca los que recuerdas.");
  await tap("Ver los que no marqué");
  await screen.findByRole("link", { name: "Corregir Comida corrida" });
  expect(screen.queryByRole("button", { name: /Aún no aparece/ })).toBeNull();
});

test("agregar el que falta abre Otro con lo que falta y al guardar vuelve a la cuenta ya cuadrada", async () => {
  const api = closingApi({ accounts: [NOMINA, CASH] });
  const router = openApp(pageOf(CASH.id));
  await answer("¿Cuánto efectivo tienes hoy?", "380");
  await tap("Agregar el que falta");
  await screen.findByText("Si fue en diciembre, cambia la fecha.");
  await tap("Elige la categoría");
  await tap("Comida");
  await tap("Guardar");
  await screen.findByText("Cuadra al centavo");
  expect(api.bodies("create")).toMatchObject([
    { type: "expense", cents: 12_000, accountId: CASH.id },
  ]);
  expect(router.state.location.search).toBe(`?cuenta=${CASH.id}`);
});

test("en la tarjeta, lo que falta con más disponible es un pago hacia ella", async () => {
  closingApi({ accounts: [NOMINA, CARD], movements: [{ ...LUNCH, accountId: CARD.id }] });
  openApp(pageOf(CARD.id));
  await answer("¿Cuánto crédito disponible tienes hoy en Azul?", "50000");
  await tap("Agregar el que falta");
  await button("A Azul");
  expect((await screen.findByRole("status", { name: "Monto" })).textContent).toBe("$90.50");
});

test("un ajuste se confirma, queda con nombre y se puede deshacer", async () => {
  const api = closingApi({ accounts: [NOMINA] });
  openApp(PAGE);
  await answer("¿Cuánto hay hoy en Nómina?", "9990");
  await tap("No lo encuentro: registrar un ajuste de $10.00");
  expect(api.bodies("create")).toEqual([]);
  await tap("Registrar ajuste");
  await screen.findByText("Cuadra al centavo");
  expect(api.bodies("create")).toMatchObject([
    {
      type: "adjustment",
      cents: -1_000,
      date: "2026-12-31",
      name: "Ajuste del cierre de diciembre",
    },
  ]);
  await tap("Deshacer");
  await screen.findByText("Faltan $10.00 por registrar");
});

test("lo que cuadró otro día sigue cuadrando y dice con qué día", async () => {
  const api = closingApi({
    accounts: [NOMINA],
    answers: { [NOMINA.id]: answered(1_000_000, "2026-12-31") },
  });
  openApp(pageOf(NOMINA.id));
  await screen.findByText("Con lo que había el 31 de diciembre de 2026.");
  await button("Cerrar diciembre");
  expect(api.bodies("check")).toEqual([]);
});

test("una diferencia de otro día vuelve a preguntar cuánto hay hoy", async () => {
  closingApi({
    accounts: [NOMINA],
    answers: { [NOMINA.id]: answered(900_000, "2026-12-31") },
  });
  openApp(PAGE);
  await screen.findByText(/El 31 de diciembre de 2026 respondiste \$9,000\.00/);
  expect(screen.queryByText(/por registrar/)).toBeNull();
});

test("si al cerrar una cuenta ya no cuadra, lo dice", async () => {
  const api = closingApi({
    accounts: [NOMINA],
    answers: { [NOMINA.id]: answered(1_000_000) },
  });
  api.failNext("close", () => fail(409, "Falta cuadrar Nómina.", "accounts_not_reconciled"));
  openApp(PAGE);
  await tap("Cerrar diciembre");
  expect((await screen.findByRole("alert")).textContent).toBe("Falta cuadrar Nómina.");
});

test("si el cierre no llega se puede reintentar", async () => {
  const api = closingApi({ accounts: [NOMINA] });
  api.failNext("month", () => fail(400));
  openApp(PAGE);
  await tap("Reintentar");
  await screen.findByRole("textbox", { name: "¿Cuánto hay hoy en Nómina?" });
});

test("una cuenta archivada a la mitad ya no se pregunta", async () => {
  closingApi({ accounts: [NOMINA, { ...CASH, archived: true }] });
  openApp(pageOf(CASH.id));
  await screen.findByRole("heading", { name: "Esta cuenta ya no entra en el cierre" });
  await button("Seguir con Nómina");
});

test("el último mes cerrado se reabre después de confirmar", async () => {
  const api = closingApi({
    accounts: [NOMINA],
    answers: { [NOMINA.id]: answered(1_000_000) },
    closings: [{ month: "2026-12", closedAt: 1 }],
  });
  openApp(PAGE);
  await tap("Reabrir diciembre");
  const sheet = await screen.findByRole("dialog", { name: "¿Reabrir diciembre?" });
  expect(api.bodies("reopen")).toHaveLength(0);
  await userEvent.click(within(sheet).getByRole("button", { name: "Reabrir diciembre" }));
  await button("Cerrar diciembre");
});

test("un mes cerrado que no es el último no ofrece reabrirse", async () => {
  vi.setSystemTime(new Date("2027-02-01T12:00:00"));
  closingApi({
    accounts: [NOMINA],
    answers: { [NOMINA.id]: answered(1_000_000) },
    closings: [
      { month: "2027-01", closedAt: 2 },
      { month: "2026-12", closedAt: 1 },
    ],
  });
  openApp(PAGE);
  await button("Listo");
  expect(screen.queryByRole("button", { name: "Reabrir diciembre" })).toBeNull();
});

test("un mes que no ha terminado regresa a Cuentas", async () => {
  closingApi({ accounts: [NOMINA] });
  openApp("/cuentas/cierre/2027-01");
  await screen.findByRole("heading", { level: 1, name: "Cuentas" });
});
