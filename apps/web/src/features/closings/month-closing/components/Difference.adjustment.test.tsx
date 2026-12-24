import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { HOLD_MS } from "@/core/notice/action-notice";
import { openApp } from "@/test/open-app";
import { fail } from "@/test/stub-api";
import { closingApi } from "../../test/closing-api.ts";
import {
  answer,
  endClosingDay,
  NOMINA,
  PAGE,
  startClosingDay,
  tap,
  TODAY,
} from "../../test/closing-page.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(startClosingDay);
afterEach(endClosingDay);

const QUESTION = "¿Cuánto hay hoy en «Nómina»?";

/** El reloj de la prueba también mueve los temporizadores. */
const fakeTimers = () =>
  vi.useFakeTimers({
    toFake: ["Date", "setTimeout", "clearTimeout"],
    shouldAdvanceTime: true,
    now: new Date(`${TODAY}T12:00:00`),
  });
/** Hasta entonces, tocar otra vez es el segundo toque de un doble toque. */
const passDoubleTap = () => vi.advanceTimersByTimeAsync(HOLD_MS);

const openAdjustment = async () => {
  const api = closingApi({ accounts: [NOMINA] });
  openApp(PAGE);
  await answer(QUESTION, "9990");
  await tap("No lo encuentro: registrar un ajuste de $10.00");
  return api;
};

test("un ajuste se confirma y queda con nombre", async () => {
  const api = await openAdjustment();
  const sentBefore = api.bodies("create");

  await tap("Registrar ajuste");

  expect(await screen.findByText("Cuadra al centavo")).toBeTruthy();
  expect(sentBefore).toEqual([]);
  expect(api.bodies("create")).toMatchObject([
    {
      type: "adjustment",
      cents: -1_000,
      date: "2026-12-31",
      name: "Ajuste del cierre de diciembre",
    },
  ]);
});

test("un ajuste se puede deshacer", async () => {
  await openAdjustment();
  await tap("Registrar ajuste");

  await tap("Deshacer");

  expect(await screen.findByText(/^Cuadraba con \$9,990\.00/)).toBeTruthy();
});

test("si el ajuste no se registra, lo dice la hoja", async () => {
  const api = await openAdjustment();
  api.failNext("create", () => fail(503, "El servidor no respondió."));

  await tap("Registrar ajuste");

  const alert = await within(await screen.findByRole("dialog")).findByRole("alert");
  expect(alert.textContent).toBe("El servidor no respondió.");
});

test("repetir un ajuste tras un fallo manda el mismo id", async () => {
  fakeTimers();
  const api = await openAdjustment();
  api.failNext("create", () => fail(503));
  await tap("Registrar ajuste");
  await screen.findByRole("alert");
  await passDoubleTap();

  await tap("Registrar ajuste");
  await screen.findByText("Cuadra al centavo");

  const ids = api.bodies("create").map(({ id }) => id);
  expect(ids).toEqual([ids[0], ids[0]]);
});
