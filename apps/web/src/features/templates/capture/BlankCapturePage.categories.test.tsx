import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { buildCategory } from "@/features/categories/test/category.factory";
import { button, sheetOptions, tap, typeAmount } from "@/test/actions";
import { fail } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { openBlank } from "../test/capture-page.ts";
import { NOON } from "../test/december-templates.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

const PHARMACY = buildCategory({ id: testId(500), name: "Farmacia y más" });
const THIRTEEN = [
  PHARMACY,
  ...Array.from({ length: 12 }, (_, i) =>
    buildCategory({ id: testId(501 + i), name: `Categoría ${i + 1}` }),
  ),
];

test("se ofrecen las activas de un gasto, por nombre si no se han usado", async () => {
  await openBlank();

  await tap("Categoría");
  await button("Comida");

  expect(await sheetOptions("¿En qué fue?")).toEqual(["Comida", "Servicios"]);
});

test("si no llega el uso reciente, se ofrecen por nombre", async () => {
  await openBlank({ totals: () => fail() });

  await tap("Categoría");
  await button("Comida");

  expect(await sheetOptions("¿En qué fue?")).toEqual(["Comida", "Servicios"]);
});

test("con más de 12 hay un buscador, que no abre el teclado del teléfono", async () => {
  await openBlank({ categories: THIRTEEN });

  await tap("Categoría");

  const search = await screen.findByLabelText("Buscar categoría");
  expect(document.activeElement).not.toBe(search);
});

test("se buscan por inicio de palabra, sin acentos", async () => {
  await openBlank({ categories: THIRTEEN });
  await tap("Categoría");

  await userEvent.type(await screen.findByLabelText("Buscar categoría"), "MAS far");

  expect(await sheetOptions("¿En qué fue?")).toEqual(["Farmacia y más"]);
});

test("se guarda con la que se encontró", async () => {
  const { bodies } = await openBlank({ categories: THIRTEEN });
  await typeAmount("1");
  await tap("Elige la categoría");
  await userEvent.type(await screen.findByLabelText("Buscar categoría"), "far");
  await tap("Farmacia y más");

  await tap("Guardar");

  expect(await screen.findByText("Farmacia y más, Nómina")).toBeTruthy();
  expect(bodies("record")).toEqual([expect.objectContaining({ categoryId: PHARMACY.id })]);
});

test("si no hay ninguna con ese nombre lo dice", async () => {
  await openBlank({ categories: THIRTEEN });
  await tap("Categoría");

  await userEvent.type(await screen.findByLabelText("Buscar categoría"), "macia");

  expect(await screen.findByText("Ninguna categoría se llama así.")).toBeTruthy();
  expect(await sheetOptions("¿En qué fue?")).toEqual([]);
});

test("borrar la búsqueda las regresa", async () => {
  await openBlank({ categories: THIRTEEN });
  await tap("Categoría");
  await userEvent.type(await screen.findByLabelText("Buscar categoría"), "macia");

  await tap("Borrar búsqueda");

  expect(await sheetOptions("¿En qué fue?")).toHaveLength(13);
});
