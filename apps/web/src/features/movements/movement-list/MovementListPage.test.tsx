import { act, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vite-plus/test";
import type { MovementPage } from "contract";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
import { alerts, button, follow, tap, title } from "@/test/actions";
import { scrollToObserved } from "@/test/intersection-observer";
import { openApp } from "@/test/open-app";
import { signedInApi } from "@/test/signed-in-api";
import { fail, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { buildMovement } from "../test/movement.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

const NEW = buildMovement({
  id: testId(1),
  name: "Despensa",
  date: "2024-03-05",
  categoryId: testId(201),
});
const OLD = buildMovement({ id: testId(2), name: "Zapatos", date: "2024-03-02" });

type Answer = () => MovementPage | Response;

/** Dos páginas: en la primera está Despensa y en la segunda, Zapatos. Se cambian a media prueba. */
function openList(change: { first?: Answer; second?: Answer } = {}) {
  const pages: { first: Answer; second: Answer } = {
    first: () => ({ movements: [NEW], nextCursor: "c1" }),
    second: () => ({ movements: [OLD], nextCursor: null }),
    ...change,
  };
  const requests = stubApi({
    ...signedInApi({
      accounts: () => [buildAccount({ id: testId(101), name: "Nómina", archived: true })],
      categories: () => [buildCategory({ id: testId(201), name: "Hogar" })],
    }),
    "/movements": ({ cursor }) => (cursor ? pages.second() : pages.first()),
  });
  return { pages, requests, router: openApp("/movimientos") };
}

test("cada fila dice qué fue, su categoría, su cuenta aunque esté archivada, el monto y la fecha", async () => {
  openList();

  const row = await screen.findByRole("listitem");

  expect(row.textContent).toBe("DespensaHogar\u00a0· NóminaGasto, −$845.005 mar 2024");
});

const CIRCLES = [
  ["Gasto", "Gasto"],
  ["Ingreso", "Ingreso"],
  ["Transferir", "Transferencia"],
];

test.each(CIRCLES)("«%s» abre la captura de ese tipo: %s", async (circle, type) => {
  openList();

  await follow(circle);

  expect(await title(type)).toBeTruthy();
});

test.each(CIRCLES)("al regresar de «%s» vuelve a Movimientos", async (circle, type) => {
  const { router } = openList();
  await follow(circle);
  await title(type);

  await tap("Volver");

  expect(await title("Movimientos")).toBeTruthy();
  expect(router.state.location.pathname).toBe("/movimientos");
});

test("al acercarse al final carga la página siguiente, y al terminar no ofrece más", async () => {
  openList();
  await button("Ver anteriores");

  act(scrollToObserved);

  expect(await screen.findByText("Zapatos")).toBeTruthy();
  expect(screen.getByText("Despensa")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Ver anteriores" })).toBeNull();
});

test("si una página falla lo dice y conserva lo cargado", async () => {
  openList({ second: () => fail() });

  await tap("Ver anteriores");

  await waitFor(() => expect(alerts()).toEqual(["No se pudo."]));
  expect(screen.getByText("Despensa")).toBeTruthy();
});

test("una página que falló no se vuelve a pedir sola", async () => {
  const { requests } = openList({ second: () => fail() });
  await tap("Ver anteriores");
  await button("Reintentar");
  const before = requests.length;

  act(scrollToObserved);

  expect(requests).toHaveLength(before);
});

test("una página que falló se carga al reintentar", async () => {
  const { pages } = openList({ second: () => fail() });
  await tap("Ver anteriores");
  await screen.findByRole("alert");
  pages.second = () => ({ movements: [OLD], nextCursor: null });

  await tap("Reintentar");

  expect(await screen.findByText("Zapatos")).toBeTruthy();
  expect(alerts()).toEqual([]);
});

test("si no carga nada, lo dice", async () => {
  openList({ first: () => fail() });

  await waitFor(() => expect(alerts()).toEqual(["No se pudo."]));
});

test("si no cargó nada, se carga al reintentar", async () => {
  const { pages } = openList({ first: () => fail() });
  await screen.findByRole("alert");
  pages.first = () => ({ movements: [NEW], nextCursor: null });

  await tap("Reintentar");

  expect(await screen.findByText("Despensa")).toBeTruthy();
});

test("sin movimientos lo dice", async () => {
  openList({ first: () => ({ movements: [], nextCursor: null }) });

  expect(await screen.findByText("Aún no hay movimientos")).toBeTruthy();
});

test("si la sesión venció, pide iniciarla de nuevo", async () => {
  openList({ first: () => fail(401) });

  expect(await title("Inicia sesión")).toBeTruthy();
});
