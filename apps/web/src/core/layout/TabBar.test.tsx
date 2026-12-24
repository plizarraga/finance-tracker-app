import { screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vite-plus/test";
import { openApp } from "@/test/open-app";
import { signedInApi } from "@/test/signed-in-api";
import { fail, type Handler, held, stubApi } from "@/test/stub-api";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

/** Abre la app en esa dirección, con lo que responde la API al pedir la sesión. */
function open(path: string, session?: Handler) {
  localStorage.setItem(
    "saved-data",
    JSON.stringify({ version: 1, accounts: [], categories: [], templates: [] }),
  );
  stubApi({
    ...signedInApi(),
    "/templates": () => ({ templates: [] }),
    "/movements": () => ({ movements: [], nextCursor: null }),
    "/assistants": () => ({ assistants: [] }),
    ...(session && { "/session": session }),
  });
  return openApp(path);
}
const user = (name: string) => ({ user: { name, email: "ana@example.com" } });

const tabs = async () =>
  within(await screen.findByRole("navigation", { name: "Principal" })).getAllByRole("link");
const settingsTab = async () => screen.findByRole("link", { name: "Preferencias" });
/** Los iconos no se leen en voz alta: solo se encuentran por su dibujo. */
const iconsIn = (tab: HTMLElement) => tab.querySelectorAll("svg");

test.each([
  ["/registrar", "Registrar"],
  ["/registrar/plantillas", "Registrar"],
  ["/movimientos/buscar", "Movimientos"],
  ["/cuentas", "Cuentas"],
  ["/cuentas/ajustes", "Preferencias"],
  ["/cuentas/ajustes/tema", "Preferencias"],
  ["/cuentas/ajustes/notificaciones", "Preferencias"],
  ["/cuentas/ajustes/cuentas-y-categorias", "Preferencias"],
  ["/cuentas/ajustes/asistentes", "Preferencias"],
  ["/cuentas/ajustes/asistentes/historial", "Preferencias"],
])("en %s la única pestaña marcada es %s", async (path, name) => {
  open(path);

  const all = await tabs();

  const current = all.filter((tab) => tab.getAttribute("aria-current") === "page");
  expect(current).toEqual([screen.getByRole("link", { name })]);
});

test("Preferencias enseña las iniciales de la persona, sin leerlas en voz alta", async () => {
  open("/registrar", () => user("Ana María López"));

  const tab = await settingsTab();

  await waitFor(() => expect(tab.textContent).toBe("ALPreferencias"));
});

test("mientras no se sabe de quién es la sesión, la pestaña ya está ahí", async () => {
  const session = held(user("Ana López"));
  open("/registrar", session.respond);
  const tab = await settingsTab();
  const before = tab.textContent;

  await session.release();

  expect(before).toBe("Preferencias");
  await waitFor(() => expect(tab.textContent).toBe("ALPreferencias"));
  expect(await settingsTab()).toBe(tab);
});

test.each([
  ["la persona no tiene nombre", () => user("  ")],
  ["no se pudo saber quién es", () => fail(404)],
])("si %s, enseña un icono", async (_case, session) => {
  open("/registrar", session);

  const tab = await settingsTab();

  await waitFor(() => expect(iconsIn(tab)).toHaveLength(1));
  expect(tab.textContent).toBe("Preferencias");
});
