import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { button, follow, link, sheetButton, tap, tapInSheet } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { held } from "@/test/stub-api";
import { period, rows, searchApi, searchField } from "../test/search-api.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T12:00:00") }));
afterEach(() => void vi.useRealTimers());

const IN_MONTH = "/movimientos/buscar?q=uber&mes=2026-12";
const IN_YEAR = `${IN_MONTH}&ver=anio`;
/** El título del panel que abre el nombre del periodo. */
const PANEL = "Elige un mes o un año";

test("el año lista los meses con movimientos, del más reciente al más viejo", async () => {
  searchApi();

  openApp(IN_YEAR);

  expect(await link(/^Octubre/)).toBeTruthy();
  expect(rows()).toEqual(["Octubre2 gastos$300.00", "Marzo2 gastos$300.00"]);
});

test("en el año, tocar un mes lo abre", async () => {
  searchApi();
  openApp(IN_YEAR);

  await follow(/^Octubre/);

  expect(await screen.findByText("2 gastos en octubre, $150.00 en promedio")).toBeTruthy();
  expect(period()).toBe("Octubre de 2026");
});

test("volver de un mes regresa al año", async () => {
  searchApi();
  const router = openApp(IN_YEAR);
  await follow(/^Octubre/);
  await screen.findByText("2 gastos en octubre, $150.00 en promedio");

  await router.navigate(-1);

  expect(await link(/^Marzo/)).toBeTruthy();
});

test("se puede ver un año anterior y volver al actual", async () => {
  searchApi();
  openApp(IN_YEAR);

  await tap("Año anterior");
  const inPrevious = await screen.findByText("2 gastos en 2025, $150.00 en promedio");
  await tap("Año siguiente");

  expect(inPrevious).toBeTruthy();
  expect(await screen.findByText("2 gastos en 2026, $150.00 en promedio")).toBeTruthy();
  expect((await button("Año siguiente")).getAttribute("aria-disabled")).toBe("true");
});

test("los años empiezan en 2024", async () => {
  searchApi();
  openApp(IN_YEAR);
  await tap("Año anterior");

  await tap("Año anterior");

  expect(await screen.findByText("2 gastos en 2024, $150.00 en promedio")).toBeTruthy();
  expect((await button("Año anterior")).getAttribute("aria-disabled")).toBe("true");
});

test.each([
  { what: "con resultados", isEmpty: false, text: "2 gastos en 2025, $150.00 en promedio" },
  { what: "sin resultados", isEmpty: true, text: "Nada coincide con «uber» en 2025." },
])("$what, solo el control del periodo lleva a otro año", async ({ isEmpty, text }) => {
  searchApi({ isEmpty });

  openApp("/movimientos/buscar?q=uber&mes=2025-12&ver=anio");

  expect(await screen.findByText(text)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Ver \d{4}$/ })).toBeNull();
});

test("sin resultados en el mes lo dice, y ofrece ampliar al año", async () => {
  searchApi({ isEmpty: true });
  openApp(IN_MONTH);
  const inMonth = await screen.findByText("Nada coincide con «uber» en diciembre.");

  await tap("Buscar en todo 2026");

  expect(inMonth).toBeTruthy();
  expect(await screen.findByText("Nada coincide con «uber» en 2026.")).toBeTruthy();
});

test("sin resultados en el año ofrece el anterior, hasta 2024", async () => {
  searchApi({ isEmpty: true });
  openApp(IN_YEAR);

  await tap("Buscar en todo 2025");
  await tap("Buscar en todo 2024");

  expect(await screen.findByText("Nada coincide con «uber» en 2024.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Buscar en todo/ })).toBeNull();
});

test("mientras llega la respuesta deja la anterior", async () => {
  const { network } = searchApi();
  const answer = held();
  openApp(IN_MONTH);
  await screen.findByText("Mocasines");
  network.arrival = answer.respond;

  await tap("Diciembre de 2026");
  await tapInSheet(PANEL, "Todo 2026");
  await waitFor(() => expect(period()).toBe("2026"));
  const meanwhile = [period(), screen.queryByText(/en promedio$/)?.textContent];
  await answer.release();

  expect(meanwhile).toEqual(["2026", "2 gastos en diciembre, $150.00 en promedio"]);
  expect(await screen.findByText("2 gastos en 2026, $150.00 en promedio")).toBeTruthy();
});

test("las flechas pasan al mes de junto sin perder la búsqueda", async () => {
  searchApi();
  const router = openApp(IN_MONTH);

  await tap("Mes anterior");

  expect(period()).toBe("Noviembre de 2026");
  expect(router.state.location.search).toBe("?q=uber&mes=2026-11");
});

test("del año completo se puede ir a cualquier mes de otro año", async () => {
  searchApi();
  const router = openApp(IN_YEAR);
  await tap("2026");
  await tapInSheet(PANEL, "Año anterior");

  await tapInSheet(PANEL, "Marzo de 2025");

  await waitFor(() => expect(period()).toBe("Marzo de 2025"));
  expect(router.state.location.search).toBe("?q=uber&mes=2025-03");
});

test("el panel marca lo que se está viendo: el mes o el año completo", async () => {
  searchApi();
  openApp(IN_YEAR);

  await tap("2026");

  expect((await sheetButton(PANEL, "Todo 2026")).getAttribute("aria-pressed")).toBe("true");
  expect((await sheetButton(PANEL, "Diciembre de 2026")).getAttribute("aria-pressed")).toBe(
    "false",
  );
});

test("abrir el panel sin terminar de escribir no lo cierra, y lo escrito se busca al elegir", async () => {
  // El reloj corre solo, y además se adelanta más de lo que espera el buscador.
  vi.useFakeTimers({
    toFake: ["Date", "setTimeout", "clearTimeout"],
    now: new Date("2026-12-22T12:00:00"),
    shouldAdvanceTime: true,
  });
  searchApi();
  const router = openApp(IN_MONTH);
  await userEvent.type(await searchField(), "x");
  await tap("Diciembre de 2026");
  await act(() => vi.advanceTimersByTimeAsync(1_000));

  await tapInSheet(PANEL, "Octubre de 2026");

  await waitFor(() => expect(router.state.location.search).toBe("?q=uberx&mes=2026-10"));
  expect(screen.queryByRole("dialog")).toBeNull();
});
