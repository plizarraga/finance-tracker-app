import { render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { expect, test, vi } from "vite-plus/test";
import { sessionApi } from "@/features/auth/test/session-api";
import { signOut } from "@/features/auth/test/sign-out";
import { alerts, button, follow, link, tap, title } from "@/test/actions";
import { openApp } from "@/test/open-app";
import { signedInApi } from "@/test/signed-in-api";
import { fail, stubApi } from "@/test/stub-api";
import { App } from "./App.tsx";
import { RouteError } from "./router/RouteError.tsx";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

test("abre en Registrar, con las cuatro pestañas", async () => {
  sessionApi({ isSignedIn: true });

  openApp("/");
  const nav = within(await screen.findByRole("navigation", { name: "Principal" }));
  await nav.findByText("P");
  const tabs = nav.getAllByRole("link");

  expect(await title("¿Qué registras?")).toBeTruthy();
  expect(tabs.map(({ textContent }) => textContent)).toEqual([
    "Registrar",
    "Movimientos",
    "Cuentas",
    "PTú",
  ]);
});

test.each(["Movimientos", "Cuentas"])(
  "la pestaña %s lleva a su pantalla y queda marcada como la actual",
  async (tab) => {
    sessionApi({ isSignedIn: true });
    openApp("/");

    await follow(tab);

    expect(await title(tab)).toBeTruthy();
    expect((await link(tab)).getAttribute("aria-current")).toBe("page");
  },
);

test("se cierra sesión desde la pestaña Preferencias", async () => {
  const { session } = sessionApi({ isSignedIn: true });
  openApp("/registrar");
  await follow("Tú");

  await signOut();

  expect(await title("Inicia sesión")).toBeTruthy();
  expect(session.isSignedIn).toBe(false);
});

test("si no se pudo cerrar la sesión, lo dice y la deja abierta", async () => {
  const { session } = sessionApi({ isSignedIn: true });
  openApp("/cuentas/ajustes");
  await button("Cerrar sesión");
  session.isOnline = false;

  await signOut();

  await waitFor(() => expect(alerts()).toEqual([expect.stringContaining("No hay conexión")]));
  expect(await title("Tú")).toBeTruthy();
});

test("si no hay conexión al abrir lo dice, sin sacar a la persona", async () => {
  sessionApi({ isSignedIn: true, isOnline: false });

  openApp("/movimientos");

  expect(await title("Sin conexión")).toBeTruthy();
});

test("si el servidor responde con un error al abrir, no le echa la culpa a la conexión", async () => {
  // Un 429: con un 500 la app repite sola unos segundos antes de decirlo.
  stubApi({ ...signedInApi(), "/session": () => fail(429, "Demasiados intentos.") });

  openApp("/movimientos");

  expect(await title("No se pudo abrir la app")).toBeTruthy();
  expect(screen.queryByText(/conexión/)).toBeNull();
});

test("al reintentar con conexión se abre la pantalla que se quería", async () => {
  const { session } = sessionApi({ isSignedIn: true, isOnline: false });
  openApp("/movimientos");
  await title("Sin conexión");
  session.isOnline = true;

  await tap("Reintentar");

  expect(await title("Movimientos")).toBeTruthy();
});

test("una dirección que no existe lo dice", async () => {
  sessionApi({ isSignedIn: true });

  openApp("/no-existe");

  expect(await title("Esta página no existe")).toBeTruthy();
});

test("desde una dirección que no existe se vuelve a Registrar", async () => {
  sessionApi({ isSignedIn: true });
  openApp("/no-existe");

  await follow("Ir a Registrar");

  expect(await title("¿Qué registras?")).toBeTruthy();
});

test("si una pantalla falla al cargar, ofrece recargar con la versión nueva", async () => {
  sessionApi();
  const reloadFresh = vi.fn();
  vi.stubGlobal("reloadFresh", reloadFresh);
  vi.spyOn(console, "error").mockImplementation(() => {});
  const lazy = () => Promise.reject(new TypeError("Importing failed"));
  const broken = [{ ErrorBoundary: RouteError, children: [{ path: "/", lazy }] }];
  render(<App router={createMemoryRouter(broken)} />);

  await tap("Recargar");

  expect(await title("Algo falló")).toBeTruthy();
  expect(reloadFresh).toHaveBeenCalledOnce();
});
