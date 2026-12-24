import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vite-plus/test";
import { CATALOG_PATH } from "@/features/settings/settings-path";
import { alerts, button, follow, tap, tapInSheet, tapTwice, title } from "@/test/actions";
import { errorOf, field, fill, valueOf } from "@/test/fields";
import { openApp } from "@/test/open-app";
import { fail, held } from "@/test/stub-api";
import { newCategoryPath } from "../category-paths.ts";
import {
  ARCHIVE_FOOD,
  categoryApi,
  EDIT_FOOD,
  EDIT_OLD,
  RESTORE_OLD,
} from "../test/category-api.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

const REPEATED = "Ya tienes una categoría con ese nombre.";
const essential = () => screen.findByRole<HTMLInputElement>("switch", { name: "Es esencial" });

test("crea una de ingreso desde Cuentas y categorías", async () => {
  const { created } = categoryApi();
  openApp(CATALOG_PATH);
  await follow("Nueva categoría de ingreso");
  await fill("Nombre", "Clases");

  await tap("Guardar");

  expect(await title("Cuentas y categorías")).toBeTruthy();
  expect(created).toEqual([
    { id: expect.any(String), name: "Clases", kind: "income", essential: false },
  ]);
});

test("de una de ingreso no pregunta si es esencial", async () => {
  categoryApi();

  openApp(newCategoryPath("income"));

  expect(await field("Nombre")).toBeTruthy();
  expect(screen.queryByRole("switch")).toBeNull();
});

test("una de gasto abre como está y se le puede quitar que es esencial", async () => {
  const { edited } = categoryApi();
  openApp(EDIT_FOOD);
  const before = (await essential()).checked;
  await userEvent.click(await essential());

  await tap("Guardar");

  expect(await title("Cuentas y categorías")).toBeTruthy();
  expect(before).toBe(true);
  expect(edited).toEqual([{ name: "Comida", essential: false }]);
});

test("al guardar se piden otra vez las categorías", async () => {
  const { requests } = categoryApi();
  openApp(EDIT_FOOD);
  await field("Nombre");
  const before = requests.length;

  await tap("Guardar");

  expect(await title("Cuentas y categorías")).toBeTruthy();
  expect(requests.slice(before)).toContain("/categories");
});

test("al guardar, los movimientos que ya se habían visto se piden otra vez", async () => {
  const { requests } = categoryApi();
  const router = openApp("/movimientos");
  await screen.findByText("Aún no hay movimientos");
  await router.navigate(EDIT_FOOD);
  await field("Nombre");
  const before = requests.length;

  await tap("Guardar");
  await title("Cuentas y categorías");
  await router.navigate("/movimientos");

  await waitFor(() =>
    expect(requests.slice(before)).toContainEqual(expect.stringMatching(/^\/movements/)),
  );
});

test("un nombre repetido se dice junto al nombre, sin perder lo escrito", async () => {
  const { answers } = categoryApi();
  answers.edit = () => fail(409, REPEATED, "category_name_taken");
  openApp(EDIT_FOOD);
  await fill("Nombre", "Comida fuera");

  await tap("Guardar");

  await waitFor(async () => expect(await errorOf("Nombre")).toBe(REPEATED));
  expect(alerts()).toEqual([REPEATED]);
  expect(await valueOf("Nombre")).toBe("Comida fuera");
});

test("al corregir el nombre repetido se quita su error", async () => {
  const { answers } = categoryApi();
  answers.edit = () => fail(409, REPEATED, "category_name_taken");
  openApp(EDIT_FOOD);
  await tap("Guardar");
  await screen.findByRole("alert");

  await fill("Nombre", "Comida de casa");

  await waitFor(() => expect(alerts()).toEqual([]));
  expect(await errorOf("Nombre")).toBeUndefined();
});

test("dos toques en Guardar mandan una sola petición", async () => {
  const { answers, edited } = categoryApi();
  const answer = held({});
  answers.edit = answer.respond;
  openApp(EDIT_FOOD);

  await tapTwice("Guardar");
  await button("Guardando…");
  await answer.release();

  expect(await title("Cuentas y categorías")).toBeTruthy();
  expect(edited).toHaveLength(1);
});

test("al archivar se quita el error de antes, aunque no pase por Guardar", async () => {
  const { answers } = categoryApi();
  answers.edit = () => fail(500, "Algo falló.", "internal");
  answers.archive = held().respond;
  openApp(EDIT_FOOD);
  await tap("Guardar");
  await screen.findByRole("alert");
  await tap("Archivar categoría");

  await tapInSheet("¿Archivar «Comida»?", "Archivar categoría");

  await waitFor(() => expect(alerts()).toEqual([]));
  expect(await title("Comida")).toBeTruthy();
});

test("al confirmar que se archiva, vuelve a la lista", async () => {
  const { requests } = categoryApi();
  openApp(EDIT_FOOD);
  await tap("Archivar categoría");

  await tapInSheet("¿Archivar «Comida»?", "Archivar categoría");

  expect(await title("Cuentas y categorías")).toBeTruthy();
  expect(requests).toContain(ARCHIVE_FOOD);
});

test("archivar pregunta, y dice que los movimientos se conservan", async () => {
  const { requests } = categoryApi();
  openApp(EDIT_FOOD);

  await tap("Archivar categoría");

  expect(
    await screen.findByRole("dialog", {
      name: "¿Archivar «Comida»?",
      description: "Ya no la puedes elegir al registrar. Sus movimientos se conservan.",
    }),
  ).toBeTruthy();
  expect(requests).not.toContain(ARCHIVE_FOOD);
});

test("«Cancelar» no la archiva", async () => {
  const { requests } = categoryApi();
  openApp(EDIT_FOOD);
  await tap("Archivar categoría");

  await tapInSheet("¿Archivar «Comida»?", "Cancelar");

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(requests).not.toContain(ARCHIVE_FOOD);
});

test("una archivada se restaura sin preguntar", async () => {
  const { requests } = categoryApi();
  openApp(EDIT_OLD);

  await tap("Restaurar categoría");

  expect(await title("Cuentas y categorías")).toBeTruthy();
  expect(requests).toContain(RESTORE_OLD);
});
