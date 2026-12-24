import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { follow, title } from "@/test/actions";
import { fillStorage } from "@/test/full-storage";
import { loadTheme, unloadTheme } from "@/test/load-theme";
import { openApp } from "@/test/open-app";
import { signedInApi } from "@/test/signed-in-api";
import { stubApi } from "@/test/stub-api";
import { SETTINGS_PATH, THEME_PATH } from "../settings-path.ts";

vi.mock("virtual:pwa-register/react", () => import("@/test/pwa-register"));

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
    "un valor dañado (%o) sigue al teléfono",
    (saved) => {
      localStorage.setItem("theme", saved);
      loadTheme();
      expect(painted()).toEqual(AUTO);
    },
  );

  test("si el navegador no deja leer lo guardado, sigue al teléfono", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Bloqueado", "SecurityError");
    });

    loadTheme();

    expect(painted()).toEqual(AUTO);
  });
});

describe("en Preferencias", () => {
  beforeEach(() => {
    stubApi({ ...signedInApi() });
    loadTheme();
  });

  const option = (name: string) => screen.findByRole<HTMLInputElement>("radio", { name });
  /** El que está marcado, una vez que se ve la pantalla. */
  const chosen = async () => {
    const options = await screen.findAllByRole<HTMLInputElement>("radio");
    return options.filter(({ checked }) => checked).map((one) => one.getAttribute("aria-label"));
  };
  const choose = async (name: string) => userEvent.click(await option(name));

  test("sin haber elegido, está puesta la configuración del teléfono", async () => {
    openApp(THEME_PATH);

    expect(await chosen()).toEqual(["Configuración del teléfono"]);
  });

  test("ofrece claro, oscuro y seguir al teléfono, que explica qué hace", async () => {
    openApp(THEME_PATH);
    await title("Apariencia");

    const options = screen.getAllByRole("radio");

    expect(options.map((one) => one.closest("label")?.textContent)).toEqual([
      "Modo claro",
      "Modo oscuro",
      "Configuración del teléfonoLa aplicación usará la misma configuración de tu teléfono",
    ]);
  });

  test("elegir uno lo marca y se aplica al momento", async () => {
    openApp(THEME_PATH);

    await choose("Modo oscuro");

    expect(await chosen()).toEqual(["Modo oscuro"]);
    expect(painted()).toEqual(DARK);
  });

  test("el elegido se recuerda al volver a abrir", async () => {
    openApp(THEME_PATH);
    await choose("Modo oscuro");

    loadTheme();

    expect(painted()).toEqual(DARK);
  });

  test("se puede volver a la configuración del teléfono, y también se recuerda", async () => {
    openApp(THEME_PATH);
    await choose("Modo oscuro");

    await choose("Configuración del teléfono");
    const now = painted();
    loadTheme();

    expect(now).toEqual(AUTO);
    expect(painted()).toEqual(AUTO);
  });

  test("si no se puede guardar, al menos se aplica", async () => {
    fillStorage();
    openApp(THEME_PATH);

    await choose("Modo claro");

    expect(painted()).toEqual(LIGHT);
  });

  test("Preferencias dice cuál está puesto y lleva a cambiarlo", async () => {
    localStorage.setItem("theme", "dark");
    loadTheme();
    const router = openApp(SETTINGS_PATH);

    await follow(/^Apariencia.*Modo oscuro/);

    expect(await title("Apariencia")).toBeTruthy();
    expect(router.state.location.pathname).toBe(THEME_PATH);
  });
});
