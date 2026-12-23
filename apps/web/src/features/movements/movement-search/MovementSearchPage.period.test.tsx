import { screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { button, follow, link, tap } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { held } from "@/test/stub-api";
import { period, rows, searchApi } from "../test/search-api.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T12:00:00") }));
afterEach(() => void vi.useRealTimers());

const IN_MONTH = "/movimientos/buscar?q=uber&mes=2026-12";
const IN_YEAR = `${IN_MONTH}&ver=anio`;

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
  expect(period()).toEqual(["Octubre"]);
  expect(await button("2026")).toBeTruthy();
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

  await tap("Ver 2025");

  expect(await screen.findByText("2 gastos en 2025, $150.00 en promedio")).toBeTruthy();
  expect(await button("Ver 2026")).toBeTruthy();
});

test("los años empiezan en 2024", async () => {
  searchApi();
  openApp(IN_YEAR);
  await tap("Ver 2025");

  await tap("Ver 2024");

  expect(await screen.findByText("2 gastos en 2024, $150.00 en promedio")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Ver 2023" })).toBeNull();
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

  await tap("2026");
  const meanwhile = [period(), screen.queryByText(/en promedio$/)?.textContent];
  await answer.release();

  expect(meanwhile).toEqual([["2026"], "2 gastos en diciembre, $150.00 en promedio"]);
  expect(await screen.findByText("2 gastos en 2026, $150.00 en promedio")).toBeTruthy();
});
