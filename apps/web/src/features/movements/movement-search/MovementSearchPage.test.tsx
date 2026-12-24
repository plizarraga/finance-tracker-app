import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { follow, link, tap } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { CAFE, PAYROLL, rows, searchApi, searchField } from "../test/search-api.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T12:00:00") }));
afterEach(() => void vi.useRealTimers());

const IN_DECEMBER = "2 gastos en diciembre, $150.00 en promedio";
/** Lo que se buscó por texto en cada petición. */
const textsIn = (requests: string[]) =>
  requests
    .map((request) => new URLSearchParams(request.split("?")[1]).get("q"))
    .filter((text) => text !== null);

test("vacía, lista las categorías con la más usada primero", async () => {
  searchApi();

  openApp("/movimientos/buscar");

  expect(await link("Ropa")).toBeTruthy();
  expect(rows()).toEqual(["Ropa", "Café"]);
});

test("al abrirse enfoca el campo, y la pestaña Movimientos sigue siendo la actual", async () => {
  searchApi();

  openApp("/movimientos/buscar");
  const tab = await link("Movimientos");

  expect(document.activeElement).toBe(await searchField());
  expect(tab.getAttribute("aria-current")).toBe("page");
});

test("abierta desde una cuenta busca lo suyo, con su nombre en el campo", async () => {
  const { requests } = searchApi();

  openApp(`/movimientos/buscar?cuenta=${PAYROLL.id}`);

  expect(await screen.findByText("Mocasines")).toBeTruthy();
  await waitFor(async () => expect((await searchField()).value).toBe("Nómina"));
  expect(requests).toContainEqual(expect.stringContaining(`accountId=${PAYROLL.id}`));
});

test("abierta desde una cuenta, al escribir busca en todo", async () => {
  const { requests } = searchApi();
  openApp(`/movimientos/buscar?cuenta=${PAYROLL.id}`);
  await screen.findByDisplayValue("Nómina");
  await userEvent.clear(await searchField());

  await userEvent.type(await searchField(), "uber");

  await waitFor(() => expect(requests.at(-1)).toContain("q=uber"));
  expect(requests.at(-1)).not.toContain("accountId");
});

test("escribir busca y enseña lo que encontró y cuánto suma", async () => {
  searchApi();
  const router = openApp("/movimientos/buscar");

  await userEvent.type(await searchField(), "uber");

  expect(await screen.findByText(IN_DECEMBER)).toBeTruthy();
  expect(rows()).toEqual(["MocasinesNóminaGasto, −$845.00Hoy"]);
  expect(router.state.location.search).toBe("?q=uber&mes=2026-12");
});

test("escribir una palabra pide una sola vez la lista y las sumas", async () => {
  const { requests } = searchApi();
  openApp("/movimientos/buscar");

  await userEvent.type(await searchField(), "uber");

  expect(await screen.findByText(IN_DECEMBER)).toBeTruthy();
  expect(textsIn(requests)).toEqual(["uber", "uber"]);
});

test("escribir reemplaza la entrada del historial: volver sale de la búsqueda", async () => {
  searchApi();
  const router = openApp("/movimientos", "/movimientos/buscar");
  await userEvent.type(await searchField(), "uber");
  await screen.findByText(IN_DECEMBER);

  await tap("Cerrar");

  expect(await link("Buscar por nombre, categoría o cuenta")).toBeTruthy();
  expect(router.state.location.pathname).toBe("/movimientos");
});

test("una categoría filtra por su id, no por su texto", async () => {
  const { requests } = searchApi();
  openApp("/movimientos/buscar");

  await follow("Café");

  expect(await screen.findByText(IN_DECEMBER)).toBeTruthy();
  expect(requests).toContainEqual(expect.stringContaining(`categoryId=${CAFE.id}`));
  expect(textsIn(requests)).toEqual([]);
});

test("con una categoría elegida, escribir en el campo vuelve al texto", async () => {
  searchApi();
  const router = openApp("/movimientos/buscar");
  await follow("Café");
  await screen.findByText(IN_DECEMBER);
  const before = (await searchField()).value;

  await userEvent.type(await searchField(), "s");

  await waitFor(() => expect(router.state.location.search).toBe("?q=Caf%C3%A9s&mes=2026-12"));
  expect(before).toBe("Café");
});

test("borrar vuelve a las categorías, con el campo vacío y enfocado", async () => {
  searchApi();
  openApp("/movimientos/buscar?q=uber&mes=2026-12");
  await screen.findByText("Mocasines");

  await tap("Borrar búsqueda");

  expect(await screen.findByRole("heading", { name: "Tus categorías" })).toBeTruthy();
  const input = await searchField();
  expect(input.value).toBe("");
  expect(document.activeElement).toBe(input);
});

test("con solo signos sigue en las categorías y no busca", async () => {
  const { requests } = searchApi();
  const router = openApp("/movimientos/buscar");
  await link("Ropa");
  const before = requests.length;

  await userEvent.type(await searchField(), "¿?");

  await waitFor(() => expect(router.state.location.search).toBe("?q=%C2%BF%3F&mes=2026-12"));
  expect(screen.getByRole("heading", { name: "Tus categorías" })).toBeTruthy();
  expect(requests).toHaveLength(before);
});
