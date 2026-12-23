import { expect, type Page, test } from "@playwright/test";
import { findTargetProblems } from "../support/tap-targets.ts";

type Screen = {
  name: string;
  path: string;
  /** Lo que se ve cuando ya cargó. */
  ready: (page: Page) => ReturnType<Page["getByRole"]>;
  /** Abre lo que se revisa encima de la pantalla. */
  open?: (page: Page) => Promise<void>;
};

const SCREENS: Screen[] = [
  {
    name: "Registrar",
    path: "/registrar",
    ready: (page) => page.getByRole("button", { name: /^Celular/ }),
  },
  {
    name: "Opciones en Registrar",
    path: "/registrar",
    ready: (page) => page.getByRole("button", { name: /^Celular/ }),
    open: async (page) => {
      await page.getByRole("button", { name: "Opciones de Celular" }).click();
      await expect(page.getByRole("dialog", { name: "Celular" })).toBeVisible();
    },
  },
  {
    name: "Plantillas",
    path: "/registrar/plantillas",
    ready: (page) => page.getByRole("button", { name: /^Café/ }).first(),
    open: async (page) => page.getByRole("searchbox").fill("a"),
  },
  {
    name: "Opciones en Plantillas",
    path: "/registrar/plantillas",
    ready: (page) => page.getByRole("button", { name: /^Café/ }).first(),
    open: async (page) => {
      await page.getByRole("button", { name: /^Opciones de Mantenimiento/ }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
    },
  },
  {
    name: "Movimientos",
    path: "/movimientos",
    ready: (page) => page.getByRole("listitem").first(),
  },
  {
    name: "Buscar sin texto",
    path: "/movimientos/buscar",
    ready: (page) => page.getByText("Restaurantes"),
  },
  {
    name: "Buscar",
    path: "/movimientos/buscar",
    ready: (page) => page.getByRole("searchbox"),
    open: async (page) => {
      await page.getByRole("searchbox").fill("súper");
      await expect(page.getByRole("listitem").first()).toBeVisible();
    },
  },
  {
    name: "Cuentas",
    path: "/cuentas",
    ready: (page) => page.getByRole("listitem").first(),
  },
  {
    name: "Ajustes",
    path: "/cuentas/ajustes",
    ready: (page) => page.getByRole("button", { name: "Cerrar sesión" }),
  },
];

for (const width of [320, 390]) {
  test.describe(`a ${width} px`, () => {
    test.use({ viewport: { width, height: width === 320 ? 568 : 844 } });
    for (const { name, path, ready, open } of SCREENS) {
      test(`${name}: todo se puede tocar`, async ({ page }) => {
        await page.goto(path);
        await expect(ready(page)).toBeVisible();
        await open?.(page);
        expect(await findTargetProblems(page)).toEqual([]);
      });
    }
  });
}
