import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { sessionApi } from "@/features/auth/test/session-api";
import { title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { onDesktop } from "@/test/viewport";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

beforeEach(() => {
  sessionApi({ isSignedIn: true });
  onDesktop();
});
afterEach(() => void vi.unstubAllGlobals());

const bar = async () => within(await screen.findByRole("navigation", { name: "Principal" }));

test("en la computadora la barra trae Mes y Plantillas, y la app sigue abriendo en Registrar", async () => {
  openApp("/");

  const links = (await bar()).getAllByRole("link");

  expect(await title("¿Qué registras?")).toBeTruthy();
  expect(links.map((link) => link.getAttribute("aria-label") ?? link.textContent)).toEqual([
    "Mes",
    "Movimientos",
    "Cuentas",
    "Plantillas",
    "Preferencias",
    "Registrar",
  ]);
});

test.each([
  ["/registrar", "Registrar"],
  ["/registrar/plantillas", "Plantillas"],
  ["/cuentas", "Cuentas"],
  ["/cuentas/ajustes", "Preferencias"],
  ["/cuentas/ajustes/tema", "Preferencias"],
  ["/cuentas/ajustes/asistentes", "Preferencias"],
])("en %s la única marcada como actual es %s", async (path, name) => {
  openApp(path);

  const current = (await bar()).getAllByRole("link", { current: "page" });

  expect(current).toEqual([(await bar()).getByRole("link", { name })]);
});
