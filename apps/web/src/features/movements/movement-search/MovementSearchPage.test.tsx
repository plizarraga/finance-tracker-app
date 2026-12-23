import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MovementTotal } from "contract";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
import { openApp } from "@/test/open-app";
import { signedInApi } from "@/test/signed-in-api";
import { stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { buildMovement } from "../test/movement.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

const CAFE = testId(201);
const ROPA = testId(202);
const total = (change: Partial<MovementTotal>): MovementTotal => ({
  type: "expense",
  key: null,
  toAccountId: null,
  cents: 30000,
  count: 2,
  averageCents: 15000,
  ...change,
});

let matches: (query: Record<string, string>) => boolean;
let requests: string[];

beforeEach(() => {
  vi.setSystemTime(new Date(2026, 11, 22, 12));
  matches = () => true;
  requests = stubApi({
    ...signedInApi({
      accounts: () => [buildAccount({ id: testId(101), name: "Nómina" })],
      categories: () => [
        buildCategory({ id: CAFE, name: "Café" }),
        buildCategory({ id: ROPA, name: "Ropa" }),
      ],
    }),
    "/movements": (query) => ({
      movements: matches(query) ? [buildMovement({ name: "Mocasines" })] : [],
      nextCursor: null,
    }),
    "/movements/totals": (query) => {
      if (!matches(query)) return { totals: [] };
      if (query.groupBy === "category") return { totals: [total({ key: ROPA })] };
      if (query.groupBy === "month") {
        const year = query.from?.slice(0, 4);
        return { totals: [total({ key: `${year}-03` }), total({ key: `${year}-10` })] };
      }
      return { totals: [total({})] };
    },
  });
  return () => vi.useRealTimers();
});

const field = () =>
  screen.findByRole<HTMLInputElement>("searchbox", {
    name: "Buscar por nombre, categoría o cuenta",
  });
const period = () =>
  screen.getAllByRole("button", { pressed: true }).map((button) => button.textContent);

test("vacía, enfoca el campo y lista las categorías con la más usada primero", async () => {
  openApp("/movimientos/buscar");
  await screen.findByRole("link", { name: "Ropa" });
  expect(screen.getAllByRole("listitem").map((row) => row.textContent)).toEqual(["Ropa", "Café"]);
  expect(document.activeElement).toBe(await field());
  expect(screen.getByRole("link", { name: "Movimientos" }).getAttribute("aria-current")).toBe(
    "page",
  );
});

test("abierta desde una cuenta busca lo suyo con su nombre; al escribir, busca en todo", async () => {
  openApp(`/movimientos/buscar?cuenta=${testId(101)}`);
  await screen.findByText("Mocasines");
  await waitFor(async () => expect((await field()).value).toBe("Nómina"));
  expect(requests.some((url) => url.includes(`accountId=${testId(101)}`))).toBe(true);
  await userEvent.clear(await field());
  await userEvent.type(await field(), "uber");
  await waitFor(() => expect(requests.at(-1)).toContain("q=uber"));
  expect(requests.at(-1)).not.toContain("accountId");
});

test("escribir busca una sola vez y reemplaza la entrada del historial", async () => {
  const router = openApp("/movimientos", "/movimientos/buscar");
  await userEvent.type(await field(), "uber");
  await screen.findByText("2 gastos en diciembre, $150.00 en promedio");
  expect(screen.getByRole("listitem").textContent).toBe("MocasinesNóminaGasto, −$845.00Hoy");
  expect(router.state.location.search).toBe("?q=uber&mes=2026-12");
  expect(requests.filter((request) => request.includes("q=")).map(queryOf)).toEqual([
    "uber",
    "uber",
  ]);

  await router.navigate(-1);
  await screen.findByRole("heading", { level: 1, name: "Movimientos" });
});

const queryOf = (request: string) => new URLSearchParams(request.split("?")[1]).get("q");

test("una categoría filtra por su id; escribir en el campo vuelve al texto", async () => {
  const router = openApp("/movimientos/buscar");
  await userEvent.click(await screen.findByRole("link", { name: "Café" }));
  await screen.findByText("2 gastos en diciembre, $150.00 en promedio");
  expect((await field()).value).toBe("Café");
  expect(requests.some((request) => request.includes(`categoryId=${CAFE}`))).toBe(true);
  expect(requests.some((request) => request.includes("q="))).toBe(false);

  await userEvent.type(await field(), "s");
  await waitFor(() => expect(router.state.location.search).toBe("?q=Caf%C3%A9s&mes=2026-12"));
});

test("en el año, tocar un mes lo abre, y volver regresa al año", async () => {
  const router = openApp("/movimientos/buscar?q=uber&mes=2026-12&ver=anio");
  const october = await screen.findByRole("link", { name: /^Octubre/ });
  expect(screen.getAllByRole("listitem").map((row) => row.textContent)).toEqual([
    "Octubre2 gastos$300.00",
    "Marzo2 gastos$300.00",
  ]);
  await userEvent.click(october);
  await screen.findByText("2 gastos en octubre, $150.00 en promedio");
  expect(period()).toEqual(["Octubre"]);
  expect(screen.getByRole("button", { name: "2026" })).toBeTruthy();

  await router.navigate(-1);
  await screen.findByRole("link", { name: /^Marzo/ });
});

test("los años van y vienen entre 2024 y el actual", async () => {
  openApp("/movimientos/buscar?q=uber&mes=2026-12&ver=anio");
  await userEvent.click(await screen.findByRole("button", { name: "Ver 2025" }));
  await screen.findByText("2 gastos en 2025, $150.00 en promedio");
  expect(screen.getByRole("button", { name: "Ver 2026" })).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Ver 2024" }));
  await screen.findByText("2 gastos en 2024, $150.00 en promedio");
  expect(screen.queryByRole("button", { name: "Ver 2023" })).toBeNull();
});

test("sin resultados ofrece ampliar al año, y en el año, el anterior", async () => {
  matches = () => false;
  openApp("/movimientos/buscar?q=uber&mes=2026-12");
  await screen.findByText("Nada coincide con «uber» en diciembre.");
  await userEvent.click(screen.getByRole("button", { name: "Buscar en todo 2026" }));
  await screen.findByText("Nada coincide con «uber» en 2026.");
  await userEvent.click(screen.getByRole("button", { name: "Buscar en todo 2025" }));
  await userEvent.click(await screen.findByRole("button", { name: "Buscar en todo 2024" }));
  await screen.findByText("Nada coincide con «uber» en 2024.");
  expect(screen.queryByRole("button", { name: /^Buscar en todo/ })).toBeNull();
});

test("mientras llega la respuesta deja la anterior", async () => {
  openApp("/movimientos/buscar?q=uber&mes=2026-12");
  await screen.findByText("Mocasines");
  let answer = () => {};
  const pending = new Promise<void>((resolve) => (answer = resolve));
  const respond = globalThis.fetch;
  vi.stubGlobal("fetch", async (...args: Parameters<typeof fetch>) => {
    await pending;
    return respond(...args);
  });
  await userEvent.click(screen.getByRole("button", { name: "2026" }));
  expect(period()).toEqual(["2026"]);
  expect(screen.getByText("2 gastos en diciembre, $150.00 en promedio")).toBeTruthy();
  answer();
  await screen.findByText("2 gastos en 2026, $150.00 en promedio");
});

test("borrar vuelve a las categorías; solo signos también", async () => {
  openApp("/movimientos/buscar?q=uber&mes=2026-12");
  await screen.findByText("Mocasines");
  await userEvent.click(screen.getByRole("button", { name: "Borrar búsqueda" }));
  await screen.findByRole("heading", { name: "Tus categorías" });
  const input = await field();
  expect(input.value).toBe("");
  expect(document.activeElement).toBe(input);

  const before = requests.length;
  await userEvent.type(input, "¿?");
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(screen.getByRole("heading", { name: "Tus categorías" })).toBeTruthy();
  expect(requests).toHaveLength(before);
});
