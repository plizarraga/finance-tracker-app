import { expect, type Page } from "@playwright/test";
import { addDays, localDate } from "contract";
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

/** La tarjeta del diseño: se cortó hace diez días, y las fechas cuentan desde hoy para que siempre digan lo mismo. */
const TODAY = localDate(new Date());
const STATEMENT = {
  date: addDays(TODAY, -10),
  askedCents: 845_000,
  paidCents: 0,
  remainingCents: 845_000,
  overpaidCents: 0,
  afterCents: 312_050,
  suggestedDueDate: addDays(TODAY, 10),
  movedPurchases: [],
};
const CAPTURED = {
  bankCents: 845_000,
  dueDate: addDays(TODAY, 10),
  minimumCents: 42_000,
  differenceCents: 0,
  candidates: [],
  suggestedIds: [],
};
const PAID = { ...STATEMENT, remainingCents: 0, captured: CAPTURED };
const CARD_DATA = {
  limitCents: 6_000_000,
  availableCents: 4_842_950,
  owedCents: 1_157_050,
  currentStatement: { ...STATEMENT, captured: CAPTURED },
  nextStatement: { date: addDays(TODAY, 21), suggestedDueDate: addDays(TODAY, 41) },
};
const dueOn = (days: number) => ({
  currentStatement: {
    ...STATEMENT,
    captured: { ...CAPTURED, dueDate: addDays(TODAY, days) },
  },
});

/** En qué puede ir la tarjeta. Se cambia lo que contesta la API: guardarlo cambiaría a las demás. */
const CARD_STATES: Screen[] = Object.entries({
  "por pagar": {},
  "sin comparar": { currentStatement: { ...STATEMENT, captured: null } },
  "sin comparar, con un pago parcial": {
    owedCents: 757_050,
    availableCents: 5_242_950,
    currentStatement: {
      ...STATEMENT,
      paidCents: 400_000,
      remainingCents: 445_000,
      captured: null,
    },
  },
  "sin comparar, pagada": {
    owedCents: 312_050,
    availableCents: 5_687_950,
    currentStatement: { ...STATEMENT, paidCents: 845_000, remainingCents: 0, captured: null },
  },
  "último día": dueOn(0),
  vencida: dueOn(-3),
  pagada: {
    owedCents: 312_050,
    availableCents: 5_687_950,
    currentStatement: { ...PAID, paidCents: 845_000 },
  },
  "pagaste de más": {
    owedCents: 292_050,
    availableCents: 5_707_950,
    currentStatement: { ...PAID, paidCents: 865_000, overpaidCents: 20_000 },
  },
  "el banco pide más": {
    owedCents: 1_122_050,
    availableCents: 4_877_950,
    currentStatement: {
      ...STATEMENT,
      askedCents: 810_000,
      captured: { ...CAPTURED, differenceCents: 35_000 },
    },
  },
  "el banco pide más, con un pago parcial": {
    owedCents: 1_102_050,
    availableCents: 4_897_950,
    currentStatement: {
      ...STATEMENT,
      askedCents: 810_000,
      paidCents: 20_000,
      remainingCents: 825_000,
      captured: { ...CAPTURED, differenceCents: 35_000 },
    },
  },
  "el banco pide menos": {
    owedCents: 1_192_050,
    availableCents: 4_807_950,
    currentStatement: {
      ...STATEMENT,
      askedCents: 880_000,
      captured: { ...CAPTURED, differenceCents: -35_000 },
    },
  },
  "saldo a favor": {
    owedCents: -20_000,
    availableCents: 6_020_000,
    currentStatement: {
      ...STATEMENT,
      askedCents: -20_000,
      remainingCents: 0,
      afterCents: 0,
      captured: { ...CAPTURED, bankCents: -20_000, minimumCents: null },
    },
  },
  "sin límite": { limitCents: null, availableCents: null },
  "sin día de corte": { statementDay: null, currentStatement: null, nextStatement: null },
  "antes del primer corte": { currentStatement: null },
}).map(([state, change]) => ({
  name: `Tarjeta, ${state}`,
  ...CARD,
  open: async (page) => {
    await changeResponse(page, /\/api\/v1\/cards\//, (card) => ({
      ...card,
      ...CARD_DATA,
      ...change,
    }));
    await openCard(page);
  },
}));

/** Una tarjeta de la lista de cuentas, con lo que se debe de ella. */
const listedCard = (name: string, owedCents: number, card: object) => ({
  id: name,
  name,
  kind: "credit",
  earnsYield: false,
  archived: false,
  balanceCents: -owedCents,
  card: { limitCents: null, statement: null, nextStatementDate: null, ...card },
});
const money = (name: string, kind: string, balanceCents: number) => ({
  ...listedCard(name, -balanceCents, {}),
  kind,
  card: null,
});
const statementOf = (remainingCents: number, days: number) => ({
  remainingCents,
  dueDate: addDays(TODAY, days),
});

/** Cómo se ven las tarjetas en Cuentas: las del diseño, y lo que puede faltarles. */
const ACCOUNT_STATES: Screen[] = Object.entries({
  "dos tarjetas": [
    listedCard("Tarjeta Azul", 1_157_050, {
      limitCents: 6_000_000,
      statement: statementOf(845_000, 10),
      nextStatementDate: addDays(TODAY, 21),
    }),
    listedCard("Tarjeta Verde", 124_000, {
      limitCents: 2_000_000,
      statement: statementOf(0, 5),
      nextStatementDate: addDays(TODAY, 14),
    }),
  ],
  "tarjetas con datos que faltan": [
    listedCard("Sin límite", 1_157_050, {
      statement: statementOf(845_000, -3),
      nextStatementDate: addDays(TODAY, 21),
    }),
    listedCard("Sin día de corte", 1_157_050, { limitCents: 6_000_000 }),
    listedCard("Recién creada", 0, {}),
    listedCard("Con saldo a favor", -20_000, {
      limitCents: 6_000_000,
      statement: statementOf(0, 5),
      nextStatementDate: addDays(TODAY, 14),
    }),
    listedCard("Pasada del límite", 6_050_000, {
      limitCents: 6_000_000,
      statement: statementOf(5_900_000, 0),
      nextStatementDate: addDays(TODAY, 21),
    }),
  ],
}).map(([state, cards]) => ({
  name: `Cuentas, ${state}`,
  ...START,
  open: async (page) => {
    await visit(page, "/cuentas", () =>
      changeResponse(page, /\/api\/v1\/accounts\?/, () => ({
        accounts: [
          ...cards,
          money("Débito", "checking", 2_430_000),
          money("Efectivo", "cash", 85_000),
        ],
      })),
    );
    await expect(page.getByRole("button", { name: /^Débito/ })).toBeVisible();
  },
}));

const STATES = [...VACANT, ...LOADING, ...FAILED];

const TEMPLATES: Screen = {
  name: "Plantillas",
  path: "/registrar/plantillas",
  ready: button(/^Seguro del departamento/),
};

/** Una con el mismo nombre que otra de `SCREENS` va en su lugar: la de Plantillas se mide con la lista filtrada. */
export const EXTRA_PHONE: Screen[] = [
  TEMPLATES,
  NO_RESULTS,
  NOT_FOUND,
  BROKEN,
  ...CARD_STATES,
  ...ACCOUNT_STATES,
  ...STATES,
];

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
  ...CARD_STATES,
  ...ACCOUNT_STATES,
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
