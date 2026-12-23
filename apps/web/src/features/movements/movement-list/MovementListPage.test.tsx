import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MovementPage } from "contract";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { buildAccount } from "@/features/accounts/test/account.factory";
import { buildCategory } from "@/features/categories/test/category.factory";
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

let page: (cursor: string | undefined) => MovementPage | Response;
let requests: string[];

beforeEach(() => {
  page = (cursor) =>
    cursor ? { movements: [OLD], nextCursor: null } : { movements: [NEW], nextCursor: "c1" };
  requests = stubApi({
    ...signedInApi({
      accounts: () => [buildAccount({ id: testId(101), name: "Nómina", archived: true })],
      categories: () => [buildCategory({ id: testId(201), name: "Hogar" })],
    }),
    "/movements": ({ cursor }) => page(cursor),
  });
});

test("cada fila dice qué fue, su categoría, su cuenta aunque esté archivada, el monto y la fecha", async () => {
  openApp("/movimientos");
  const row = await screen.findByRole("listitem");
  expect(row.textContent).toBe("DespensaHogar\u00a0· NóminaGasto, −$845.005 mar 2024");
});

test.each([
  ["Gasto", "Gasto"],
  ["Ingreso", "Ingreso"],
  ["Transferir", "Transferencia"],
])("«%s» abre la captura de ese tipo y al regresar vuelve a Movimientos", async (circle, type) => {
  const router = openApp("/movimientos");
  await userEvent.click(await screen.findByRole("link", { name: circle }));
  await screen.findByRole("heading", { level: 1, name: type });
  await userEvent.click(screen.getByRole("button", { name: "Volver" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/movimientos"));
});

test("al acercarse al final carga la página siguiente, y al terminar no ofrece más", async () => {
  openApp("/movimientos");
  await screen.findByRole("button", { name: "Ver anteriores" });
  act(scrollToObserved);
  await screen.findByText("Zapatos");
  expect(screen.getByText("Despensa")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Ver anteriores" })).toBeNull();
});

test("si una página falla conserva lo cargado, no insiste sola y ofrece reintentar", async () => {
  const working = page;
  page = (cursor) => (cursor ? fail() : working(cursor));
  openApp("/movimientos");
  await userEvent.click(await screen.findByRole("button", { name: "Ver anteriores" }));
  expect((await screen.findByRole("alert")).textContent).toBe("No se pudo.");
  expect(screen.getByText("Despensa")).toBeTruthy();

  const before = requests.length;
  act(scrollToObserved);
  expect(requests).toHaveLength(before);

  page = working;
  await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  await screen.findByText("Zapatos");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("si no carga nada, lo dice y ofrece reintentar", async () => {
  const working = page;
  page = () => fail();
  openApp("/movimientos");
  await screen.findByRole("alert");
  page = working;
  await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  await screen.findByText("Despensa");
});

test("sin movimientos lo dice", async () => {
  page = () => ({ movements: [], nextCursor: null });
  openApp("/movimientos");
  await screen.findByText("Aún no hay movimientos");
});

test("si la sesión venció, pide iniciarla de nuevo", async () => {
  page = () => fail(401);
  openApp("/movimientos");
  await screen.findByRole("heading", { level: 1, name: "Inicia sesión" });
});
