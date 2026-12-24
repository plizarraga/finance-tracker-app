import { screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
import { button, follow, link, tap } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { signedInApi } from "@/test/signed-in-api";
import { stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { onDesktop } from "@/test/viewport";
import { buildMovement } from "../test/movement.factory.ts";
import { period, searchApi, searchField } from "../test/search-api.ts";
import { buildTotal } from "../test/total.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T12:00:00") });
  onDesktop();
});
afterEach(() => void vi.useRealTimers());

/** Lo que dice cada celda de las filas de una tabla, sin su encabezado. */
async function cells(name: string) {
  const table = await screen.findByRole("table", { name });
  const [, ...rows] = within(table).getAllByRole<HTMLTableRowElement>("row");
  return rows.map((row) => Array.from(row.cells, (cell) => cell.textContent));
}

test("cada movimiento dice su nombre, categoría y cuentas, y su fecha debajo del monto", async () => {
  const [debit, cash, fun] = [testId(101), testId(102), testId(201)];
  stubApi({
    ...signedInApi({
      accounts: () => [
        buildAccount({ id: debit, name: "Débito" }),
        buildAccount({ id: cash, name: "Efectivo" }),
      ],
      categories: () => [buildCategory({ id: fun, name: "Salidas" })],
    }),
    "/movements/totals": () => ({ totals: [buildTotal({})] }),
    "/movements": () => ({
      movements: [
        buildMovement({
          name: "Cine",
          cents: 25_050,
          date: "2026-12-20",
          accountId: debit,
          categoryId: fun,
        }),
        buildMovement({
          name: "Retiro",
          type: "transfer",
          cents: 50_000,
          date: "2026-12-03",
          accountId: debit,
          toAccountId: cash,
        }),
      ],
      nextCursor: null,
    }),
  });

  openApp("/movimientos");

  expect(await cells("Movimientos en diciembre")).toEqual([
    ["Cine", "Salidas", "Débito", "Gasto, −$250.5020 dic"],
    ["Retiro", "", "Débito a Efectivo", "Transferencia, $500.003 dic"],
  ]);
});

test("sin buscar nada enseña el mes completo, con su suma, cuántos son y su promedio", async () => {
  const { requests } = searchApi();

  openApp("/movimientos");

  expect(await screen.findByText("2 gastos en diciembre, $150.00 en promedio")).toBeTruthy();
  expect(requests).toContain("/movements/totals?from=2026-12-01&to=2026-12-31&groupBy=none");
});

test("tocar un movimiento lo abre", async () => {
  searchApi();
  const router = openApp("/movimientos");

  await follow("Mocasines");

  await waitFor(() =>
    expect(router.state.location.pathname).toMatch(/^\/movimientos\/[0-9a-f-]{36}$/),
  );
});

test("escribir busca ahí mismo sin soltar el campo, y la dirección lo guarda", async () => {
  const { requests } = searchApi();
  const router = openApp("/movimientos");
  const field = await searchField();

  await userEvent.type(field, "uber");

  await waitFor(() => expect(router.state.location.search).toBe("?q=uber&mes=2026-12"));
  await waitFor(() =>
    expect(requests).toContain(
      "/movements/totals?q=uber&from=2026-12-01&to=2026-12-31&groupBy=none",
    ),
  );
  expect(document.activeElement).toBe(field);
});

test("lo que se abre desde una categoría llega puesto en el campo", async () => {
  searchApi();

  openApp(`/movimientos/buscar?categoria=${testId(201)}&mes=2026-11`);

  await waitFor(async () => expect((await searchField()).value).toBe("Café"));
  expect(period()).toBe("Noviembre de 2026");
});

test("las flechas cambian de mes, y no pasan del actual", async () => {
  searchApi();
  const router = openApp("/movimientos?mes=2026-11");

  await tap("Mes siguiente");

  expect((await button("Mes siguiente")).getAttribute("aria-disabled")).toBe("true");
  expect(router.state.location.search).toBe("?mes=2026-12");
});

test("el año es una tabla de sus meses", async () => {
  searchApi();

  openApp("/movimientos?mes=2026-12&ver=anio");

  expect(await cells("Meses de 2026")).toEqual([
    ["Octubre", "2 gastos", "$300.00"],
    ["Marzo", "2 gastos", "$300.00"],
  ]);
});

test("en el año las flechas cambian de año, y los meses abren su tabla", async () => {
  searchApi();
  openApp("/movimientos?mes=2026-12&ver=anio");
  await tap("Año anterior");
  await screen.findByRole("table", { name: "Meses de 2025" });

  await follow("Octubre");

  expect(await screen.findByRole("table", { name: "Movimientos en octubre" })).toBeTruthy();
});

test("un mes sin movimientos lo dice", async () => {
  searchApi({ isEmpty: true });

  openApp("/movimientos");

  expect(await screen.findByText("Sin movimientos en diciembre")).toBeTruthy();
  expect(screen.queryByRole("table")).toBeNull();
});

test("una búsqueda sin resultados dice qué buscó y en dónde", async () => {
  searchApi({ isEmpty: true });

  openApp("/movimientos/buscar?q=uber&mes=2026-12");

  expect(await screen.findByText("Nada coincide con «uber» en diciembre.")).toBeTruthy();
});

test("en el teléfono Movimientos sigue siendo la lista", async () => {
  vi.unstubAllGlobals();
  searchApi();

  openApp("/movimientos");

  expect(await link("Buscar por nombre, categoría o cuenta")).toBeTruthy();
  expect(screen.queryByRole("table")).toBeNull();
});

test("el total va primero, y el buscador justo antes de la tabla", async () => {
  searchApi();
  openApp("/movimientos");

  const total = await screen.findByText("2 gastos en diciembre, $150.00 en promedio");
  const table = await screen.findByRole("table", { name: "Movimientos en diciembre" });
  const field = await searchField();

  expect(total.compareDocumentPosition(field)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(field.compareDocumentPosition(table)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});
