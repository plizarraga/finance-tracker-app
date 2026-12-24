import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { alerts, button, follow, link, tap, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { testId } from "@/test/test-id";
import { COFFEE, GROCERIES, NOON, PHONE_DUE, TODAY } from "../test/december-templates.ts";
import { rowsIn } from "../test/register-page.ts";
import { templateApi } from "../test/template-api.ts";
import { buildTemplate } from "../test/template.factory.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

const LATE = buildTemplate({
  id: testId(304),
  name: "Agua",
  repeatMonths: 1,
  nextDate: "2026-12-21",
  anchorDay: 21,
});
const EIGHT = Array.from({ length: 8 }, (_, i) =>
  buildTemplate({ id: testId(400 + i), name: `Otra ${i + 1}`, cents: 1_000 }),
);

test("arriba van todas las que tocan, primero la más atrasada, y solo ellas tienen opciones", async () => {
  templateApi({ templates: [...EIGHT, PHONE_DUE, LATE] });
  openApp("/registrar");

  expect(await rowsIn("Te toca")).toEqual([
    "AguaNóminaGasto, −$300Ayer",
    "CelularNóminaGasto, −$300Hoy",
  ]);
  expect(screen.getAllByRole("button", { name: /^Opciones de/ })).toHaveLength(2);
});

test("debajo van solo seis más, cada una con su cuenta", async () => {
  templateApi({ templates: [...EIGHT, PHONE_DUE, LATE] });
  openApp("/registrar");

  expect(await rowsIn("Plantillas")).toEqual([
    "Otra 1NóminaGasto, −$10",
    "Otra 2NóminaGasto, −$10",
    "Otra 3NóminaGasto, −$10",
    "Otra 4NóminaGasto, −$10",
    "Otra 5NóminaGasto, −$10",
    "Otra 6NóminaGasto, −$10",
  ]);
});

test("una fijada lo dice junto a su nombre", async () => {
  templateApi({ templates: [{ ...COFFEE, pinned: true }] });
  openApp("/registrar");

  expect(await rowsIn("Plantillas")).toEqual(["CaféFijadaNóminaGasto, −$57.50"]);
});

test("sin monto también dice su tipo", async () => {
  templateApi({
    templates: [
      GROCERIES,
      { ...PHONE_DUE, name: "Honorarios", type: "income", cents: null, nextDate: TODAY },
    ],
  });
  openApp("/registrar");

  expect(await rowsIn("Te toca")).toEqual(["HonorariosNóminaIngresoHoy"]);
  expect(await rowsIn("Plantillas")).toEqual(["DespensaNóminaGasto"]);
});

test("buscar encuentra también las que no caben, y quita los círculos", async () => {
  templateApi({ templates: [...EIGHT, { ...COFFEE, lastUsedAt: null, name: "Tía Café" }] });
  openApp("/registrar");
  await rowsIn("Plantillas");
  const before = screen.queryByRole("button", { name: /^Tía Café/ });

  await userEvent.type(screen.getByRole("searchbox", { name: "Buscar plantilla" }), "cafe");

  const found = within(await screen.findByRole("main")).getAllByRole("listitem");
  expect(before).toBeNull();
  expect(found.map(({ textContent }) => textContent)).toEqual(["Tía CaféNóminaGasto, −$57.50"]);
  expect(screen.queryByRole("link", { name: "Gasto" })).toBeNull();
});

test("al borrar la búsqueda regresan los círculos", async () => {
  templateApi({ templates: [COFFEE] });
  openApp("/registrar");
  await userEvent.type(await screen.findByRole("searchbox", { name: "Buscar plantilla" }), "cafe");

  await tap("Borrar búsqueda");

  expect(await link("Gasto")).toBeTruthy();
});

test("sin plantillas lo dice, y deja los círculos pero no el buscador", async () => {
  templateApi();
  openApp("/registrar");

  expect(await screen.findByText("Aún no hay plantillas")).toBeTruthy();
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(await link("Nueva plantilla")).toBeTruthy();
});

test.each([
  ["Gasto", "Gasto"],
  ["Ingreso", "Ingreso"],
  ["Transferir", "Transferencia"],
  ["Nueva plantilla", "Nueva plantilla"],
])("el círculo «%s» abre «%s»", async (circle, name) => {
  templateApi({ templates: [COFFEE] });
  openApp("/registrar");

  await follow(circle);

  expect(await title(name)).toBeTruthy();
});

test("si no llegan las plantillas, dice por qué", async () => {
  templateApi().goDown();
  openApp("/registrar");

  expect(await button("Reintentar")).toBeTruthy();
  expect(alerts()).toEqual(["No se pudo leer."]);
});

test("al reintentar con éxito se ven las plantillas", async () => {
  const api = templateApi({ templates: [COFFEE] });
  api.goDown();
  openApp("/registrar");
  await button("Reintentar");
  api.comeBack();

  await tap("Reintentar");

  expect(await button(/^Café/)).toBeTruthy();
});
