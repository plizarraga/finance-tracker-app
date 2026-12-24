import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { button, resumeAt, sheetOptions, tap } from "@/test/actions";
import { openCapture, typeDate } from "../test/capture-page.ts";
import { NOON, PHONE } from "../test/december-templates.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

test("la hoja de la fecha ofrece hoy, ayer u otra", async () => {
  await openCapture(PHONE);

  await tap("Fecha: Hoy");

  expect(await sheetOptions("¿Cuándo fue?")).toEqual(["Hoy", "Ayer", "Listo"]);
  expect(screen.getByLabelText("Otra fecha")).toBeTruthy();
});

test("elegir ayer se ve en su celda", async () => {
  await openCapture(PHONE);
  await tap("Fecha: Hoy");

  await tap("Ayer");

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(await button("Fecha: Ayer")).toBeTruthy();
});

test("otro día se aplica hasta tocar «Listo», y con ese se guarda", async () => {
  const { bodies } = await openCapture(PHONE);
  await tap("Fecha: Hoy");
  await typeDate("2026-12-18");
  await typeDate("2026-11-12");
  await tap("Listo");
  await button(/12 nov/);

  await tap("Guardar");

  expect(await button("Listo")).toBeTruthy();
  expect(bodies("record")).toEqual([expect.objectContaining({ date: "2026-11-12" })]);
});

test("una fecha ya elegida se puede cambiar por otro día", async () => {
  await openCapture(PHONE);
  await tap("Fecha: Hoy");
  await tap("Ayer");
  await tap("Fecha: Ayer");
  await typeDate("2026-11-12");

  await tap("Listo");

  expect(await button(/12 nov/)).toBeTruthy();
});

test.each([
  ["a medias", "", "Elige una fecha."],
  ["que no llega", "2027-01-31", "Todavía no llega ese día."],
  ["anterior a las cuentas", "2023-12-31", "Elige del 1 de enero de 2024 en adelante."],
])("una fecha %s no se aplica, y dice por qué", async (_, value, error) => {
  await openCapture(PHONE);
  await tap("Fecha: Hoy");
  await typeDate(value);

  await tap("Listo");

  expect(await screen.findByText(error)).toBeTruthy();
  expect(screen.getByRole("dialog", { name: "¿Cuándo fue?" })).toBeTruthy();
});

test("cerrar la hoja con una fecha que no se acepta deja la que estaba", async () => {
  await openCapture(PHONE);
  await tap("Fecha: Hoy");
  await typeDate("2023-12-31");
  await tap("Listo");

  await tap("Cerrar");

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(await button("Fecha: Hoy")).toBeTruthy();
});

test("abierta desde ayer se guarda con la fecha de hoy", async () => {
  const { bodies } = await openCapture(PHONE);
  resumeAt(new Date("2026-12-23T08:00:00"));

  await tap("Guardar");

  expect(await button("Listo")).toBeTruthy();
  expect(bodies("record")).toEqual([expect.objectContaining({ date: "2026-12-23" })]);
});

test("una fecha elegida no cambia aunque cambie el día", async () => {
  const { bodies } = await openCapture(PHONE);
  resumeAt(new Date("2026-12-23T08:00:00"));
  await tap("Fecha: Hoy");
  await tap("Ayer");
  resumeAt(new Date("2026-12-24T08:00:00"));
  await button(/22 dic/);

  await tap("Guardar");

  expect(await button("Listo")).toBeTruthy();
  expect(bodies("record")).toEqual([expect.objectContaining({ date: "2026-12-22" })]);
});
