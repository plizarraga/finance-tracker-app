import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { follow, tap, tapInSheet, title } from "@/test/actions";
import { choose, errorOf, field, fill, setDate, valueOf } from "@/test/fields";
import { fail, held } from "@/test/stub-api";
import { testId } from "@/test/test-id";
import { FOOD, GROCERIES, HOME, movementApi, openMovement } from "../test/movement-page.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T12:00:00") }));
afterEach(() => void vi.useRealTimers());

const openCategories = async () => userEvent.click(await field("Categoría"));

test("tocar una fila lo abre con lo que tiene", async () => {
  movementApi();

  await openMovement();

  expect([await valueOf("Nombre"), await valueOf("Monto"), await valueOf("Fecha")]).toEqual([
    "Despensa",
    "845.00",
    "2026-11-03",
  ]);
});

test("guardar conserva su fecha original y vuelve", async () => {
  const { sent } = movementApi();
  await openMovement();
  await fill("Nombre", "Súper");

  await tap("Guardar");

  expect(await title("Movimientos")).toBeTruthy();
  expect(sent).toEqual([
    {
      method: "PUT",
      id: GROCERIES.id,
      body: {
        type: "expense",
        name: "Súper",
        note: "",
        cents: 84_500,
        date: "2026-11-03",
        accountId: testId(101),
        categoryId: HOME.id,
      },
    },
  ]);
});

test("la categoría se cambia en una hoja", async () => {
  const { sent } = movementApi();
  await openMovement();
  await openCategories();

  await tapInSheet("¿En qué fue?", "Comida");
  const chosen = (await field("Categoría")).textContent;
  await tap("Guardar");

  expect(await title("Movimientos")).toBeTruthy();
  expect(chosen).toBe("Comida");
  expect(sent).toEqual([
    expect.objectContaining({ body: expect.objectContaining({ categoryId: FOOD.id }) }),
  ]);
});

test("con pocas categorías, la hoja no trae buscador, y la archivada que tenía se puede conservar", async () => {
  movementApi({ categories: [{ ...HOME, archived: true }, FOOD] });
  await openMovement();

  await openCategories();

  const sheet = within(await screen.findByRole("dialog", { name: "¿En qué fue?" }));
  expect(
    await sheet.findByRole("button", { name: "Hogar (archivada)", pressed: true }),
  ).toBeTruthy();
  expect(sheet.queryByLabelText("Buscar categoría")).toBeNull();
});

test("volver a abrirlo enseguida trae lo que se acaba de guardar, aunque la lista no se haya actualizado", async () => {
  const { answers } = movementApi();
  await openMovement();
  answers.list = held().respond;
  await fill("Monto", "12.5");
  await tap("Guardar");

  await follow(/\$12\.50/);

  expect(await valueOf("Monto")).toBe("12.50");
});

test("la fecha no puede ser anterior a cuando empieza su cuenta", async () => {
  const { sent } = movementApi();
  await openMovement();
  const { min } = (await field("Fecha")) as HTMLInputElement;
  await setDate("Fecha", "2026-05-31");

  await tap("Guardar");

  await waitFor(async () =>
    expect(await errorOf("Fecha")).toMatch(/cuando empieza la cuenta «Nómina»/),
  );
  expect(min).toBe("2026-06-01");
  expect(sent).toEqual([]);
});

test("la fecha rechazada se puede corregir y guardar", async () => {
  const { sent } = movementApi();
  await openMovement();
  await setDate("Fecha", "2026-05-31");
  await tap("Guardar");
  await setDate("Fecha", "2026-11-05");

  await tap("Guardar");

  expect(await title("Movimientos")).toBeTruthy();
  expect(sent).toEqual([
    expect.objectContaining({ body: expect.objectContaining({ date: "2026-11-05" }) }),
  ]);
});

test("un rechazo de la API se ve junto a su campo, y no se sale", async () => {
  const { answers } = movementApi();
  answers.write = () => fail(422, "Esa categoría está archivada.", "category_archived");
  await openMovement();

  await tap("Guardar");

  await waitFor(async () =>
    expect(await errorOf("Categoría")).toBe("Esa categoría está archivada."),
  );
});

test("de ahí sale una plantilla nueva, sin fecha", async () => {
  movementApi();
  await openMovement();

  await tap("Guardar como plantilla");

  expect(await title("Nueva plantilla")).toBeTruthy();
  expect([await valueOf("Nombre"), (await field("Categoría")).textContent]).toEqual([
    "Despensa",
    "Hogar",
  ]);
  expect(screen.queryByLabelText("Próxima fecha")).toBeNull();
});

test("si esa plantilla se repite, propone hoy y no la fecha del movimiento", async () => {
  movementApi();
  await openMovement();
  await tap("Guardar como plantilla");

  await choose("Se repite", "Cada mes");

  expect(await valueOf("Próxima fecha")).toBe("2026-12-22");
});
