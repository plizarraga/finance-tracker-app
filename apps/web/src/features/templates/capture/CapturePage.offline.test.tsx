import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { alerts, button, tap, tapInSheet, title, typeAmount, typedAmount } from "@/test/actions";
import { fail, offline } from "@/test/stub-api";
import { chooseCategory, openBlank, openBlankFrom, openCapture } from "../test/capture-page.ts";
import {
  CASH,
  CHECKING,
  FOOD,
  GROCERIES,
  NOON,
  PHONE_DUE,
  TODAY,
} from "../test/december-templates.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

const KEPT = "Quedó en el teléfono. Se va a enviar solo en cuanto se pueda.";

const monthClosed = () => fail(409, "Diciembre ya está cerrado.", "month_closed");

/** Registra $300 del Celular que toca hoy, ya sin red. */
async function captureOffline() {
  const api = await openCapture(PHONE_DUE);
  api.disconnect();
  await tap("Guardar");
  await screen.findByText(KEPT);
  return api;
}

/** Captura $80 sin plantilla del tipo que se elija, ya sin red. */
async function captureBlank(kind: string) {
  const api = await openBlank();
  api.disconnect();
  await tap("Gasto");
  await tapInSheet("¿Qué es?", kind);
  await typeAmount("80");
  return api;
}

test("la que pide el monto se registra sin red, y la confirmación no dice que se guardó", async () => {
  const { disconnect } = await openCapture(GROCERIES);
  disconnect();
  await typeAmount("99");

  await tap("Guardar");

  expect(await screen.findByText(KEPT)).toBeTruthy();
  expect(await title(/^Por enviar: ?.+99\.00$/)).toBeTruthy();
  expect(screen.queryByText(/Guardado/)).toBeNull();
});

test("un gasto sin plantilla se envía completo al volver la red", async () => {
  const { stored, reconnect } = await captureBlank("Gasto");
  await chooseCategory("Comida");
  await tap("Guardar");
  await screen.findByText(KEPT);

  reconnect();

  await waitFor(() => expect(stored()).toHaveLength(1));
  expect(stored()).toEqual([
    expect.objectContaining({ type: "expense", cents: 8_000, categoryId: FOOD, date: TODAY }),
  ]);
});

test("un ingreso sin plantilla se envía completo al volver la red", async () => {
  const { stored, reconnect } = await captureBlank("Ingreso");
  await chooseCategory("Sueldo");
  await tap("Guardar");
  await screen.findByText(KEPT);

  reconnect();

  await waitFor(() => expect(stored()).toHaveLength(1));
  expect(stored()).toEqual([expect.objectContaining({ type: "income", cents: 8_000 })]);
});

test("una transferencia sin plantilla se envía completa al volver la red", async () => {
  const { stored, reconnect } = await captureBlank("Transferencia");
  await tap("Elige a dónde va");
  await tapInSheet("¿A dónde va?", "Efectivo");
  await tap("Guardar");
  await screen.findByText(KEPT);

  reconnect();

  await waitFor(() => expect(stored()).toHaveLength(1));
  expect(stored()).toEqual([
    expect.objectContaining({ type: "transfer", accountId: CHECKING, toAccountId: CASH }),
  ]);
});

test("si se envía con la confirmación abierta, pasa a decir que se guardó", async () => {
  const { reconnect } = await captureOffline();

  reconnect();

  expect(await title(/^Guardado: ?.+300\.00$/)).toBeTruthy();
  expect(screen.queryByText(KEPT)).toBeNull();
});

test("si al enviarlo no se acepta, la confirmación abierta dice por qué", async () => {
  const { answerNext, reconnect } = await captureOffline();
  answerNext("record", monthClosed);

  reconnect();

  expect(await screen.findByText(/^No se pudo enviar\. Diciembre ya está cerrado\./)).toBeTruthy();
  expect(await title(/^No se pudo enviar: ?.+300\.00$/)).toBeTruthy();
});

test("«Deshacer» sin red vuelve a lo tecleado", async () => {
  await captureOffline();

  await tap("Deshacer");

  expect(await button("Guardar")).toBeTruthy();
  expect(await typedAmount()).toBe("$300");
});

test("lo que se deshizo sin red no se manda nunca", async () => {
  const { bodies, reconnect } = await captureOffline();
  await tap("Deshacer");
  await button("Guardar");

  reconnect();

  await waitFor(() => expect(screen.queryByText(/Sin conexión/)).toBeNull());
  expect(bodies("record")).toHaveLength(0);
});

test("si se sale mientras guarda y no hay red, Registrar dice que quedó en el teléfono", async () => {
  const { router, answerNext } = await openCapture(PHONE_DUE);
  let cut = () => {};
  answerNext("record", async () => {
    await new Promise<void>((resolve) => (cut = resolve));
    return offline();
  });
  await tap("Guardar");
  await router.navigate(-1);
  await title("¿Qué registras?");

  cut();

  expect(await screen.findByText("Celular, $300 quedó en el teléfono")).toBeTruthy();
});

test("lo que no se acepta con el formulario abierto se corrige ahí, y al salir no queda nada", async () => {
  const { router, answerNext } = await openCapture(PHONE_DUE);
  answerNext("record", monthClosed);
  await tap("Guardar");
  await waitFor(() => expect(alerts()).toContain("Diciembre ya está cerrado."));

  await router.navigate(-1);

  expect(await title("¿Qué registras?")).toBeTruthy();
  expect(screen.queryByText(/no se pudo enviar/)).toBeNull();
});

test("si se sale mientras guarda y no se acepta, se queda con su motivo", async () => {
  const { router, answerNext } = await openCapture(PHONE_DUE);
  let reject = () => {};
  answerNext("record", async () => {
    await new Promise<void>((resolve) => (reject = resolve));
    return monthClosed();
  });
  await tap("Guardar");
  await router.navigate(-1);
  await title("¿Qué registras?");

  reject();

  expect(await button("1 no se pudo enviar.")).toBeTruthy();
});

test("lo que se registra desde otra pantalla sigue pidiendo red", async () => {
  const { disconnect } = await openBlankFrom("/movimientos", {
    type: "expense",
    returnTo: "/movimientos",
  });
  disconnect();
  await typeAmount("80");
  await chooseCategory("Comida");

  await tap("Guardar");

  expect((await screen.findByRole("alert")).textContent).toContain("No se guardó");
  expect(await button("Reintentar")).toBeTruthy();
});
