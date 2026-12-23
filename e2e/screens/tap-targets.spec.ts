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

const button = (name: string | RegExp) => (page: Page) => page.getByRole("button", { name });
const heading = (name: string) => (page: Page) => page.getByRole("heading", { name });

/** Desde Registrar, abre Capturar con la despensa, que pide el monto. */
async function capture(page: Page) {
  await page.getByRole("button", { name: /^Despensa/ }).click();
  await expect(page.getByRole("button", { name: "Punto decimal" })).toBeVisible();
}

const typeAmount = async (page: Page) => {
  for (const key of ["8", "4", "5"]) {
    await page.getByRole("button", { name: key, exact: true }).click();
  }
};

/** Toca una píldora o el título y espera su hoja. */
const openSheet = (name: string | RegExp) => async (page: Page) => {
  await page.getByRole("button", { name }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
};

const OTHER = { path: "/registrar/otro", ready: button("Punto decimal") };
const CAPTURE = { path: "/registrar", ready: button(/^Despensa/) };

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
    name: "Capturar",
    ...CAPTURE,
    open: async (page) => {
      await capture(page);
      await typeAmount(page);
    },
  },
  {
    name: "Cuentas en Capturar",
    ...CAPTURE,
    open: async (page) => {
      await capture(page);
      await openSheet(/^Cuenta:/)(page);
    },
  },
  {
    name: "Nombre en Capturar",
    ...CAPTURE,
    open: async (page) => {
      await capture(page);
      await openSheet(/cambiar nombre$/)(page);
    },
  },
  { name: "Otro", ...OTHER, open: typeAmount },
  { name: "Tipo en Otro", ...OTHER, open: openSheet(/^Gasto/) },
  { name: "Categorías en Otro", ...OTHER, open: openSheet("Categoría") },
  { name: "Fecha en Otro", ...OTHER, open: openSheet("Hoy") },
  {
    name: "Confirmación",
    ...OTHER,
    open: async (page) => {
      await typeAmount(page);
      await page.getByRole("button", { name: "Elige la categoría" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Restaurantes" }).click();
      await page.getByRole("button", { name: "Guardar", exact: true }).click();
      // Los botones descansan un momento, para el segundo toque de un doble toque.
      await page.getByRole("button", { name: "Guardar como plantilla" }).click({ trial: true });
    },
  },
  {
    name: "Plantilla nueva",
    path: "/registrar/plantillas/nueva",
    ready: heading("Nueva plantilla"),
    open: async (page) => {
      await page.getByLabel("Se repite").selectOption("Cada mes");
      await expect(page.getByLabel("Próxima fecha")).toBeVisible();
    },
  },
  {
    name: "Plantilla",
    path: "/registrar",
    ready: button(/^Celular/),
    open: async (page) => {
      await page.getByRole("button", { name: "Opciones de Celular" }).click();
      await page.getByRole("button", { name: "Editar plantilla" }).click();
      await expect(page.getByRole("button", { name: "Borrar plantilla" })).toBeVisible();
    },
  },
  {
    name: "Movimiento",
    path: "/movimientos",
    ready: (page) => page.getByRole("listitem").first(),
    open: async (page) => {
      await page.getByRole("listitem").filter({ hasText: "Restaurantes" }).first().click();
      await expect(page.getByRole("button", { name: "Borrar" })).toBeVisible();
    },
  },
  {
    name: "Categorías en Movimiento",
    path: "/movimientos",
    ready: (page) => page.getByRole("listitem").first(),
    open: async (page) => {
      await page.getByRole("listitem").filter({ hasText: "Restaurantes" }).first().click();
      await openSheet(/^Categoría:/)(page);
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
