import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type Category, createCategorySchema, updateCategorySchema } from "contract";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { makeCategory } from "@/features/movements/test/movement.factory";
import { openApp } from "@/test/open-app";
import { fail, stubApi } from "@/test/stub-api";
import { testId } from "@/test/test-id";

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], updateServiceWorker: () => {} }),
}));

const FOOD = makeCategory(testId(1), "Comida", { essential: true });
const PAY = makeCategory(testId(2), "Sueldo", { kind: "income" });
const OLD = makeCategory(testId(3), "Vieja", { archived: true });

let categories: Category[];
let requests: string[];
let edited: () => unknown;
let archived: () => unknown;
const sent: unknown[] = [];

beforeEach(() => {
  categories = [FOOD, PAY, OLD];
  sent.length = 0;
  edited = () => ({});
  archived = () => ({});
  requests = stubApi({
    "/session": () => ({ user: { name: "Prueba", email: "prueba@example.com" } }),
    "/accounts": () => ({ accounts: [] }),
    "/categories": () => ({ categories }),
    "/movements": () => ({ movements: [], nextCursor: null }),
    "POST /categories": (_, body) => {
      sent.push(createCategorySchema.parse(body));
      return {};
    },
    [`PATCH /categories/${FOOD.id}`]: (_, body) => {
      sent.push(updateCategorySchema.parse(body));
      return edited();
    },
    [`POST /categories/${FOOD.id}/archive`]: () => archived(),
    [`POST /categories/${OLD.id}/restore`]: () => ({}),
  });
});

const inCatalog = () => screen.findByRole("heading", { level: 1, name: "Cuentas y categorías" });

test("la lista separa gastos, ingresos y, al final, las archivadas", async () => {
  openApp("/cuentas/ajustes/cuentas-y-categorias");
  await screen.findByText("Comida");
  const sections = screen.getAllByRole("region");
  expect(sections.map((s) => s.querySelector("h2")?.textContent)).toEqual([
    "Cuentas",
    "Categorías de gasto",
    "Categorías de ingreso",
    "Archivadas",
  ]);
  expect(
    sections.map((s) => [...s.querySelectorAll("li")].map((li) => li.textContent?.trim())),
  ).toEqual([[], ["ComidaEsencial"], ["Sueldo"], ["ViejaCategoría de gasto"]]);
});

test("crea una de ingreso desde Cuentas y categorías, sin preguntar si es esencial", async () => {
  openApp("/cuentas/ajustes/cuentas-y-categorias");
  await userEvent.click(await screen.findByRole("link", { name: "Categoría de ingreso" }));
  await userEvent.type(await screen.findByLabelText("Nombre"), "Clases");
  expect(screen.queryByRole("switch")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await inCatalog();
  expect(sent).toEqual([
    { id: expect.any(String), name: "Clases", kind: "income", essential: false },
  ]);
});

test("edita una de gasto y vuelve a pedir categorías y movimientos", async () => {
  const router = openApp("/movimientos");
  await screen.findByText("Aún no hay movimientos");
  await router.navigate(`/cuentas/ajustes/categorias/${FOOD.id}`);
  const essential = await screen.findByRole<HTMLInputElement>("switch", { name: "Es esencial" });
  expect(essential.checked).toBe(true);
  await userEvent.click(essential);
  requests.length = 0;
  await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await inCatalog();
  expect(sent).toEqual([{ name: "Comida", essential: false }]);
  expect(requests).toContain("/categories");
  await router.navigate("/movimientos");
  await waitFor(() => expect(requests.some((r) => r.startsWith("/movements"))).toBe(true));
});

test("un nombre repetido se dice junto al nombre, sin perder lo escrito", async () => {
  edited = () => fail(409, "Ya tienes una categoría con ese nombre.", "category_name_taken");
  openApp(`/cuentas/ajustes/categorias/${FOOD.id}`);
  const name = await screen.findByLabelText<HTMLInputElement>("Nombre");
  await userEvent.type(name, " fuera");
  await userEvent.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(name.getAttribute("aria-invalid")).toBe("true"));
  expect(screen.getByRole("alert").textContent).toBe("Ya tienes una categoría con ese nombre.");
  expect(name.value).toBe("Comida fuera");
  await userEvent.type(name, " de casa");
  await waitFor(() => expect(name.getAttribute("aria-invalid")).toBeNull());
  expect(screen.queryByRole("alert")).toBeNull();
});

test("dos toques en Guardar mandan una sola petición", async () => {
  let answer: (body: unknown) => void = () => {};
  edited = () => new Promise((resolve) => (answer = resolve));
  openApp(`/cuentas/ajustes/categorias/${FOOD.id}`);
  const button = await screen.findByRole("button", { name: "Guardar" });
  act(() => {
    button.click();
    button.click();
  });
  await screen.findByRole("button", { name: "Guardando…" });
  answer({});
  await inCatalog();
  expect(sent).toHaveLength(1);
});

test("al archivar se quita el error de antes, aunque no pase por Guardar", async () => {
  edited = () => fail(500, "Algo falló.", "internal");
  openApp(`/cuentas/ajustes/categorias/${FOOD.id}`);
  await userEvent.click(await screen.findByRole("button", { name: "Guardar" }));
  await screen.findByRole("alert");
  let answer: (body: unknown) => void = () => {};
  archived = () => new Promise((resolve) => (answer = resolve));
  await userEvent.click(screen.getByRole("button", { name: "Archivar categoría" }));
  const sheet = within(await screen.findByRole("dialog"));
  await userEvent.click(sheet.getByRole("button", { name: "Archivar categoría" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  answer({});
  await inCatalog();
});

test("archivar pregunta, y «Cancelar» no la archiva", async () => {
  openApp(`/cuentas/ajustes/categorias/${FOOD.id}`);
  await userEvent.click(await screen.findByRole("button", { name: "Archivar categoría" }));
  const sheet = within(
    await screen.findByRole("dialog", {
      name: "¿Archivar «Comida»?",
      description: "Ya no la puedes elegir al registrar. Sus movimientos se conservan.",
    }),
  );
  await userEvent.click(sheet.getByRole("button", { name: "Cancelar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(requests).not.toContain(`POST /categories/${FOOD.id}/archive`);
});

test("una archivada se restaura sin preguntar", async () => {
  openApp(`/cuentas/ajustes/categorias/${OLD.id}`);
  await userEvent.click(await screen.findByRole("button", { name: "Restaurar categoría" }));
  await inCatalog();
  expect(requests).toContain(`POST /categories/${OLD.id}/restore`);
});
