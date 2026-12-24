import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { sheetOptions, tap } from "@/test/actions";
import { COFFEE, NOON, PHONE_DUE } from "../test/december-templates.ts";
import { openRegister } from "../test/register-page.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

/** Toca desde el 30 de noviembre; se repite el 31, que noviembre no tiene. */
const LATE_PHONE = { ...PHONE_DUE, nextDate: "2026-11-30", anchorDay: 31 };

test("las opciones de una que toca", async () => {
  openRegister();

  await tap("Opciones de Celular");

  expect(await sheetOptions("Celular")).toEqual([
    "Registrar con otro monto o fecha",
    "Saltar esta vez",
    "Editar plantilla",
  ]);
});

test("«Saltar esta vez» cierra la hoja y manda la fecha que se salta", async () => {
  const { bodies } = openRegister([LATE_PHONE]);
  await tap("Opciones de Celular");

  await tap("Saltar esta vez");

  expect(await screen.findByText("«Celular»: se saltó esta vez")).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(bodies("skip")).toEqual([{ dueDate: "2026-11-30" }]);
});

test("deshacer un salto regresa la fecha, con el día en que se repite", async () => {
  const { bodies } = openRegister([LATE_PHONE]);
  await tap("Opciones de Celular");
  await tap("Saltar esta vez");

  await tap("Deshacer");

  await waitFor(() =>
    expect(bodies("update")).toEqual([
      expect.objectContaining({
        name: "Celular",
        nextDate: "2026-11-30",
        repeatMonths: 1,
        anchorDay: 31,
      }),
    ]),
  );
});

test("si ya se había pasado en otro teléfono, dice que está al día y no ofrece deshacer", async () => {
  const { answerNext } = openRegister();
  answerNext("skip", () => ({
    skipped: false,
    template: { ...PHONE_DUE, nextDate: "2027-01-22" },
  }));
  await tap("Opciones de Celular");

  await tap("Saltar esta vez");

  expect(await screen.findByText("«Celular» ya estaba al día")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Deshacer" })).toBeNull();
});

test("deshacer un salto no pisa una fecha que cambió después", async () => {
  const { bodies, changeTemplates } = openRegister();
  await tap("Opciones de Celular");
  await tap("Saltar esta vez");
  await screen.findByText("«Celular»: se saltó esta vez");
  changeTemplates([{ ...PHONE_DUE, nextDate: "2027-02-22" }, COFFEE]);

  await tap("Deshacer");

  expect(await screen.findByText(/La plantilla cambió mientras tanto/)).toBeTruthy();
  expect(bodies("update")).toEqual([]);
});
