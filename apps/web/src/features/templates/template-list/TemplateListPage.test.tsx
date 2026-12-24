import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { HOLD_MS } from "@/core/notice/action-notice";
import { button, follow, sheetOptions, tap, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { COFFEE, NOON, PHONE } from "../test/december-templates.ts";
import { templateApi } from "../test/template-api.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

const PHONE_LATER = {
  ...PHONE,
  name: "Teléfono",
  repeatMonths: 1,
  nextDate: "2026-12-25",
  anchorDay: 25,
};

/** Los renglones no cambian de lugar mientras puede llegar el segundo toque de un doble toque. */
const AFTER_HOLD = { timeout: 2 * HOLD_MS };

function openList() {
  const api = templateApi({ templates: [PHONE_LATER, COFFEE] });
  openApp("/registrar/plantillas");
  return api;
}
const rows = async () =>
  within(await screen.findByRole("list"))
    .getAllByRole("listitem")
    .map(({ textContent }) => textContent);

test("están todas, en el orden de Registrar y con cada cuánto se repiten", async () => {
  openList();

  expect(await rows()).toEqual([
    "CaféNóminaGasto, −$57.50",
    "TeléfonoCada mes, el 25\u00a0· NóminaGasto, −$30025 dic",
  ]);
});

test("solo la fijada lo dice junto a su nombre", async () => {
  templateApi({ templates: [{ ...PHONE_LATER, pinned: true }, COFFEE] });
  openApp("/registrar/plantillas");

  expect(await rows()).toEqual([
    expect.stringMatching(/^TeléfonoFijada/),
    expect.stringMatching(/^CaféNómina/),
  ]);
});

test("«Nueva» abre una plantilla nueva", async () => {
  openList();

  await follow("Nueva plantilla");

  expect(await title("Nueva plantilla")).toBeTruthy();
});

test("sin plantillas lo dice, y no enseña el buscador", async () => {
  templateApi();
  openApp("/registrar/plantillas");

  expect(await screen.findByText("Aún no hay plantillas")).toBeTruthy();
  expect(screen.queryByRole("searchbox")).toBeNull();
});

test("busca sin acentos", async () => {
  openList();

  await userEvent.type(
    await screen.findByRole("searchbox", { name: "Buscar plantilla" }),
    "telefono",
  );

  expect(await rows()).toEqual([expect.stringContaining("Teléfono")]);
});

test("si no hay ninguna con ese nombre lo dice", async () => {
  openList();

  await userEvent.type(
    await screen.findByRole("searchbox", { name: "Buscar plantilla" }),
    "telefono x",
  );

  expect(await screen.findByText("Nada coincide con «telefono x».")).toBeTruthy();
});

test("borrar la búsqueda las regresa", async () => {
  openList();
  await userEvent.type(
    await screen.findByRole("searchbox", { name: "Buscar plantilla" }),
    "telefono x",
  );

  await tap("Borrar búsqueda");

  expect(await rows()).toHaveLength(2);
});

test("tocar una la registra igual que en Registrar", async () => {
  openList();

  await tap(/^Café/);

  expect(await screen.findByText("Café, $57.50 guardado")).toBeTruthy();
});

test.each([
  [
    "Teléfono",
    ["Registrar con otro monto o fecha", "Saltar esta vez", "Fijar arriba", "Editar plantilla"],
  ],
  ["Café", ["Registrar con otro monto o fecha", "Fijar arriba", "Editar plantilla"]],
])("«Saltar esta vez» solo sale en las que se repiten: %s", async (name, options) => {
  openList();

  await tap(`Opciones de ${name}`);

  expect(await sheetOptions(name)).toEqual(options);
});

test("al cerrar la hoja de una se puede abrir la de otra", async () => {
  openList();
  await tap("Opciones de Café");

  await tap("Cerrar");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await tap("Opciones de Teléfono");

  expect(await screen.findByRole("dialog", { name: "Teléfono" })).toBeTruthy();
});

test("fijar arriba la pone primero", async () => {
  openList();
  await tap("Opciones de Teléfono");

  await tap("Fijar arriba");

  expect(await screen.findByText("«Teléfono» quedó arriba")).toBeTruthy();
  await waitFor(async () => expect((await rows())[0]).toContain("Teléfono"), AFTER_HOLD);
});

test("fijar arriba parte de lo más nuevo y no regresa una fecha que ya avanzó", async () => {
  const { bodies, changeTemplates } = openList();
  await tap("Opciones de Teléfono");
  await button("Fijar arriba");
  changeTemplates([{ ...PHONE_LATER, nextDate: "2027-01-25" }, COFFEE]);

  await tap("Fijar arriba");

  expect(await screen.findByText("«Teléfono» quedó arriba")).toBeTruthy();
  expect(bodies("update")).toEqual([
    expect.objectContaining({ pinned: true, nextDate: "2027-01-25" }),
  ]);
});
