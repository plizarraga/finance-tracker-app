import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { loadTheme, unloadTheme } from "@/test/load-theme";
import { openApp } from "@/test/open-app";
import { stubApi } from "@/test/stub-api";

vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({ needRefresh: [false, () => {}], updateServiceWorker: () => {} }),
}));

const LIGHT_BAR = "#f0f1f6";
const DARK_BAR = "#0b0d17";

/** Lo que el navegador lee para pintar: el tema de la página, `color-scheme` y el color de la barra. */
const painted = () => ({
  theme: document.documentElement.dataset.theme,
  scheme: document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.content,
  bars: Object.fromEntries(
    [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((meta) => [
      meta.content,
      meta.getAttribute("media"),
    ]),
  ),
});

const AUTO = {
  theme: undefined,
  scheme: "light dark",
  bars: {
    [LIGHT_BAR]: "(prefers-color-scheme: light)",
    [DARK_BAR]: "(prefers-color-scheme: dark)",
  },
};
const DARK = {
  theme: "dark",
  scheme: "dark",
  bars: { [LIGHT_BAR]: "not all", [DARK_BAR]: "all" },
};
const LIGHT = {
  theme: "light",
  scheme: "light",
  bars: { [LIGHT_BAR]: "all", [DARK_BAR]: "not all" },
};

afterEach(() => {
  vi.restoreAllMocks();
  unloadTheme();
  localStorage.clear();
});

describe("al abrir la app, antes de pintar", () => {
  test("sin nada guardado sigue al teléfono", () => {
    loadTheme();
    expect(painted()).toEqual(AUTO);
  });

  test.each([
    ["dark", DARK],
    ["light", LIGHT],
  ])("aplica el tema guardado: %s", (saved, expected) => {
    localStorage.setItem("theme", saved);
    loadTheme();
    expect(painted()).toEqual(expected);
  });

  test.each(["", "azul", "null", '{"theme":"dark"}'])(
    "un valor dañado (%o) es automático",
    (saved) => {
      localStorage.setItem("theme", saved);
      loadTheme();
      expect(painted()).toEqual(AUTO);
    },
  );

  test("si el navegador no deja leer lo guardado, es automático", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Bloqueado", "SecurityError");
    });
    loadTheme();
    expect(painted()).toEqual(AUTO);
  });
});

describe("en Preferencias", () => {
  beforeEach(() => {
    stubApi({ "/session": () => ({ user: { name: "Prueba", email: "prueba@example.com" } }) });
    loadTheme();
  });

  const option = (name: string) => screen.findByRole<HTMLInputElement>("radio", { name });

  test("elegir uno se aplica al momento, se recuerda al volver a abrir y se puede deshacer", async () => {
    openApp("/cuentas/ajustes/tema");
    expect((await option("Automático")).checked).toBe(true);

    await userEvent.click(await option("Oscuro"));
    expect((await option("Oscuro")).checked).toBe(true);
    expect(painted()).toEqual(DARK);
    loadTheme();
    expect(painted()).toEqual(DARK);

    await userEvent.click(await option("Automático"));
    expect(painted()).toEqual(AUTO);
    loadTheme();
    expect(painted()).toEqual(AUTO);
  });

  test("si no se puede guardar, al menos se aplica", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Lleno", "QuotaExceededError");
    });
    openApp("/cuentas/ajustes/tema");
    await userEvent.click(await option("Claro"));
    expect(painted()).toEqual(LIGHT);
  });

  test("Preferencias dice cuál está puesto y lleva a cambiarlo", async () => {
    localStorage.setItem("theme", "dark");
    loadTheme();
    const router = openApp("/cuentas/ajustes");
    await screen.findByRole("heading", { level: 1, name: "Preferencias" });
    await userEvent.click(await screen.findByRole("link", { name: "Tema Oscuro" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/cuentas/ajustes/tema"));
    expect(screen.queryByText("Notificaciones")).toBeNull();
  });
});
