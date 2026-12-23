import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { NOON } from "@/features/templates/test/december-templates";
import { openRegister } from "@/features/templates/test/register-page";
import { tap, tapInSheet, title } from "@/test/actions";
import { fail } from "@/test/stub-api";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOON }));
afterEach(() => void vi.useRealTimers());

const QUESTION = "¿Cerrar sesión?";

/** Preferencias, con un Café que el servidor todavía no recibe. */
async function openWithUnsent() {
  const api = openRegister();
  api.answerNext("record", () => fail(503, "No disponible."));
  await tap(/^Café/);
  await screen.findByText("1 por enviar.");
  await api.router.navigate("/cuentas/ajustes");
  return api;
}

test("con algo por enviar, cerrar sesión avisa antes que se pierde", async () => {
  const { requests } = await openWithUnsent();

  await tap("Cerrar sesión");

  const sheet = await screen.findByRole("dialog", { name: QUESTION });
  expect(sheet.textContent).toContain("1 está por enviarse y se va a perder");
  expect(requests).not.toContain("POST /auth/sign-out");
});

test("«Cancelar» deja la sesión abierta y lo que falta por enviar", async () => {
  const { requests } = await openWithUnsent();
  await tap("Cerrar sesión");

  await tapInSheet(QUESTION, "Cancelar");

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(requests).not.toContain("POST /auth/sign-out");
  expect(JSON.stringify(localStorage)).toContain("outbox:");
});

test("al confirmar cierra la sesión y no queda nada en el teléfono", async () => {
  await openWithUnsent();
  await tap("Cerrar sesión");

  await tapInSheet(QUESTION, "Cerrar sesión y perderlo");

  expect(await title("Inicia sesión")).toBeTruthy();
  expect(JSON.stringify(localStorage)).not.toContain("outbox");
});

test("sin red no se cierra la sesión ni se pierde nada", async () => {
  const { disconnect } = await openWithUnsent();
  disconnect();
  await tap("Cerrar sesión");

  await tapInSheet(QUESTION, "Cerrar sesión y perderlo");

  expect((await screen.findByRole("alert")).textContent).toContain("No hay conexión");
  expect(JSON.stringify(localStorage)).toContain("outbox:");
});
