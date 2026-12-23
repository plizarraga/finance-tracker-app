import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MovementPage } from "contract";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { scrollToObserved } from "@/test/intersection-observer";
import { openApp } from "@/test/open-app";
import { fail, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { makeAccount, makeCategory, makeMovement } from "../test/movement.factory.ts";

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], updateServiceWorker: () => {} }),
}));

const NEW = makeMovement({ id: testId(1), name: "Despensa", date: "2024-03-05" });
const OLD = makeMovement({ id: testId(2), name: "Zapatos", date: "2024-03-02" });

let page: (cursor: string | undefined) => MovementPage | Response;
let requests: string[];

beforeEach(() => {
  page = (cursor) =>
    cursor ? { movements: [OLD], nextCursor: null } : { movements: [NEW], nextCursor: "c1" };
  requests = stubApi({
    "/session": () => ({ user: { name: "Prueba", email: "prueba@example.com" } }),
    "/accounts": () => ({ accounts: [makeAccount(testId(101), "Nómina", { archived: true })] }),
    "/categories": () => ({ categories: [makeCategory(testId(201), "Hogar")] }),
    "/movements": ({ cursor }) => page(cursor),
  });
});

test("agrupa por día, con el nombre de una cuenta archivada", async () => {
  openApp("/movimientos");
  const day = await screen.findByRole("region", { name: "Martes 5 de marzo de 2024" });
  expect(within(day).getByRole("listitem").textContent).toBe("DespensaNóminaGasto, $845.00");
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
