import { expect, type Page } from "@playwright/test";
import { changeResponse } from "../support/api.ts";
import {
  AMOUNTS,
  ASSISTANTS,
  button,
  CARD,
  CATALOG,
  CLOSING,
  heading,
  HISTORY,
  LOGIN,
  LOGIN_WITH_UNSENT,
  openCard,
  openClosedMonth,
  PASSKEYS,
  type Screen,
  WITH_PASSKEY,
} from "../support/screens.ts";

/** Las rutas que cargan datos al abrir. */
const LISTS = [
  ["Registrar", "/registrar"],
  ["Plantillas", "/registrar/plantillas"],
  ["Movimientos", "/movimientos"],
  ["Mes", "/mes"],
  ["Cuentas", "/cuentas"],
  ["Cuentas y categorías", CATALOG],
  ["Asistentes", ASSISTANTS],
  ["Lo que han hecho los asistentes", `${ASSISTANTS}/historial`],
  ["Passkeys", PASSKEYS],
] as const;

/** Lo que carga datos. La sesión y la foto sí contestan, para que se vea la pantalla y no la entrada. */
const DATA = /\/api\/v1\/(?!profile|session|me\b)/;
const START = { path: "/cuentas/ajustes", ready: heading("Tú") };

/** Vacío: contesta sin nada en cada lista. */
const EMPTY = {
  accounts: [],
  assistants: [],
  categories: [],
  changes: [],
  closings: [],
  movements: [],
  passkeys: [],
  templates: [],
  totals: [],
};
const emptyLists = (page: Page) =>
  changeResponse(page, DATA, (body) =>
    Object.fromEntries(
      Object.entries(body).map(([key, value]) => {
        if (key === "nextCursor") return [key, null];
        return [key, key in EMPTY ? [] : value];
      }),
    ),
  );

/** Abre la pantalla sin lo que el teléfono tenía guardado, que taparía la carga y el error. */
const visit = async (page: Page, path: string, prepare: () => Promise<unknown>) => {
  await prepare();
  await page.addInitScript(() => localStorage.removeItem("saved-data"));
  await page.goto(path);
};

const LOADING: Screen[] = LISTS.map(([name, path]) => ({
  name: `${name}, cargando`,
  ...START,
  open: async (page) => {
    await visit(page, path, () => page.route(DATA, () => new Promise(() => {})));
    await expect(page.locator("[data-slot=skeleton]").first()).toBeVisible();
  },
}));

const FAILED: Screen[] = LISTS.map(([name, path]) => ({
  name: `${name}, sin poder cargar`,
  ...START,
  open: async (page) => {
    await visit(page, path, () =>
      page.route(DATA, (route) =>
        route.fulfill({
          status: 503,
          json: { error: { code: "unavailable", message: "No disponible." } },
        }),
      ),
    );
    await expect(page.getByRole("button", { name: "Reintentar" }).first()).toBeVisible({
      timeout: 15_000,
    });
  },
}));

const VACANT: Screen[] = LISTS.filter(([name]) => name !== "Cuentas y categorías").map(
  ([name, path]) => ({
    name: `${name}, vacío`,
    ...START,
    open: async (page) => {
      await visit(page, path, () => emptyLists(page));
      await expect(
        page.getByText(/^(Aún no hay|Sin gastos|Sin movimientos)/).first(),
      ).toBeVisible();
    },
  }),
);

const NOT_FOUND: Screen = {
  name: "Página que no existe",
  path: "/no-existe",
  ready: heading("Esta página no existe"),
};
/** Una pantalla que ya no baja, como tras un despliegue con la app abierta. */
const BROKEN: Screen = {
  name: "Pantalla que falló",
  ...START,
  open: async (page) => {
    // Como si ya se hubiera recargado sola una vez, que es cuando enseña esta pantalla.
    await page.evaluate(() => sessionStorage.setItem("asset-recovery", String(Date.now())));
    await page.route(/\/assets\/ThemePage.*\.js/, (route) => route.abort());
    await page.getByRole("link", { name: "Apariencia" }).click();
    await expect(page.getByRole("heading", { name: "Algo falló" })).toBeVisible();
  },
};

const NO_RESULTS: Screen = {
  name: "Buscar sin resultados",
  path: "/movimientos/buscar",
  ready: (page) => page.getByRole("searchbox"),
  open: async (page) => {
    await page.getByRole("searchbox").fill("zapatería");
    await expect(page.getByText(/^(Nada|Sin|No)/).first()).toBeVisible();
  },
};

const STATES = [...VACANT, ...LOADING, ...FAILED];

const TEMPLATES: Screen = {
  name: "Plantillas",
  path: "/registrar/plantillas",
  ready: button(/^Seguro del departamento/),
};

/** Una con el mismo nombre que otra de `SCREENS` va en su lugar: la de Plantillas se mide con la lista filtrada. */
export const EXTRA_PHONE: Screen[] = [TEMPLATES, NO_RESULTS, NOT_FOUND, BROKEN, ...STATES];

/** En la computadora las cuentas del cierre están a un lado y el monto se escribe en un campo. */
const openCashOnDesktop = async (page: Page) => {
  await CLOSING.ready(page).click();
  await page
    .getByRole("navigation", { name: "Cuentas del cierre" })
    .getByRole("button", { name: /^Efectivo/ })
    .click();
  // Si otra captura ya lo contestó, se borra para verlo como la primera vez.
  await page.getByRole("textbox", { name: /efectivo/ }).fill("");
};

/** Pantallas que en la computadora nadie medía. */
export const EXTRA_DESKTOP: Screen[] = [
  TEMPLATES,
  LOGIN_WITH_UNSENT,
  { name: "Tarjeta", ...CARD, open: (page) => openCard(page) },
  { name: "Cuentas y categorías", path: CATALOG, ready: heading("Archivadas") },
  {
    name: "Notificaciones",
    path: "/cuentas/ajustes/notificaciones",
    ready: (page) => page.getByRole("switch", { name: "Cierre de mes" }),
  },
  { name: "Asistentes", path: ASSISTANTS, ready: (page) => page.getByRole("switch") },
  { name: "Lo que han hecho los asistentes", ...HISTORY },
  {
    name: "Movimiento",
    path: "/movimientos",
    ready: (page) => page.getByRole("link", { name: "Comida con el equipo" }).first(),
    open: async (page) => {
      await page.getByRole("link", { name: "Comida con el equipo" }).first().click();
      await expect(page.getByRole("button", { name: "Borrar gasto" })).toBeVisible();
    },
  },
  { name: "Cierre", ...CLOSING, open: openCashOnDesktop },
  { name: "Mes cerrado", ...CLOSING, open: openClosedMonth },
  {
    name: "Diferencia en el cierre",
    ...CLOSING,
    open: async (page) => {
      await openCashOnDesktop(page);
      await page.getByRole("textbox", { name: /efectivo/ }).fill(AMOUNTS.cash);
      const check = page.getByRole("button", { name: "Comprobar" });
      const unseen = page.getByRole("button", { name: "Ver los que no marqué" });
      await expect(check.or(unseen)).toBeVisible();
      if (await check.isVisible()) await check.click();
      await unseen.click();
      await expect(page.getByRole("link", { name: /^Corregir/ }).first()).toBeVisible();
    },
  },
  NOT_FOUND,
  ...STATES.filter(({ name }) => /^(Registrar|Movimientos|Mes|Cuentas),/.test(name)),
];

/** Sin sesión. Con los botones deshabilitados no hay nada que tocar, así que solo se captura. */
export const EXTRA_SIGNED_OUT: Screen[] = [
  {
    name: "Iniciar sesión, entrando",
    ...LOGIN,
    open: async (page) => {
      await page.route("**/api/v1/auth/passkey/options", () => new Promise(() => {}));
      await page.getByRole("button", { name: WITH_PASSKEY }).click();
      await expect(page.getByRole("button", { name: "Entrando…" })).toBeDisabled();
    },
  },
];
