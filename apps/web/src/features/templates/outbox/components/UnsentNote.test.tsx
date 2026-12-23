import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { resumeAt, tap, title } from "@/test/actions";
import { fail } from "@/test/stub-api";
import { closingApi } from "@/features/closings/test/closing-api";
import { CASH as CLOSING_CASH, PAGE as CLOSING_PAGE } from "@/features/closings/test/closing-page";
import { openCard } from "@/features/cards/test/card-page";
import { openApp } from "@/test/open-app";
import { onDesktop } from "@/test/viewport";
import { NOON } from "../../test/december-templates.ts";
import { openRegister } from "../../test/register-page.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

/** Un Café por enviar, y de ahí a otra pantalla. */
async function leaveUnsent(path: string) {
  const api = openRegister();
  api.answerNext("record", () => fail(503, "No disponible."));
  await tap(/^Café/);
  await screen.findByText("1 por enviar.");
  await api.router.navigate(path);
  return api;
}

test.each([
  ["Cuentas", "/cuentas"],
  ["Movimientos", "/movimientos"],
  ["Buscar y sumar", "/movimientos/buscar"],
  ["Mes", "/mes"],
])("%s dice que no cuenta lo que falta por enviar, y lleva a Registrar", async (_screen, path) => {
  await leaveUnsent(path);

  const note = await screen.findByRole("link", { name: "No incluye 1 por enviar." });

  expect(note.getAttribute("href")).toBe("/registrar");
});

test("la tabla de la computadora también lo dice", async () => {
  onDesktop();

  await leaveUnsent("/movimientos");

  expect(await screen.findByRole("link", { name: "No incluye 1 por enviar." })).toBeTruthy();
});

/** Deja un Café por enviar, con la app ya cerrada. */
async function closeWithUnsent() {
  const { router } = await leaveUnsent("/cuentas");
  router.unmount();
}

test("la tarjeta también lo dice", async () => {
  await closeWithUnsent();

  openCard();

  expect(await screen.findByRole("link", { name: "No incluye 1 por enviar." })).toBeTruthy();
});

test("el cierre de mes también lo dice", async () => {
  await closeWithUnsent();
  vi.setSystemTime(new Date("2027-01-01T12:00:00"));
  const { failNext } = closingApi({ accounts: [CLOSING_CASH] });
  failNext("create", () => fail(503, "No disponible."));

  openApp(CLOSING_PAGE);

  expect(await screen.findByRole("link", { name: "No incluye 1 por enviar." })).toBeTruthy();
});

test("al enviarse deja de decirlo", async () => {
  await leaveUnsent("/cuentas");
  await screen.findByRole("link", { name: "No incluye 1 por enviar." });

  resumeAt(NOON);

  await waitFor(() => expect(screen.queryByText(/No incluye/)).toBeNull());
  expect(await title("Cuentas")).toBeTruthy();
});
