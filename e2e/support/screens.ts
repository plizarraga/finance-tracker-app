import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import type { ClosingHint } from "contract";
import { answerRecords, changeResponse, showPhoto } from "./api.ts";
import { drawVerticalPhoto } from "./picture.ts";
import { simulateAnswers } from "./saves.ts";

export type Screen = {
  name: string;
  path: string;
  /** La respuesta simulada. Va antes de abrir la página: después, la verdadera puede llegar primero. */
  mock?: (page: Page) => Promise<unknown>;
  /** Lo que se ve cuando ya cargó; con una respuesta simulada, algo que solo sale con ella. */
  ready: (page: Page) => ReturnType<Page["getByRole"]>;
  /** Abre lo que se revisa encima de la pantalla. */
  open?: (page: Page) => Promise<void>;
};

export const button = (name: string | RegExp) => (page: Page) => page.getByRole("button", { name });
export const heading = (name: string) => (page: Page) => page.getByRole("heading", { name });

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

/** Toca un dato o el título y espera su hoja. */
const openSheet = (name: string | RegExp) => async (page: Page) => {
  await page.getByRole("button", { name }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
};

export const CATALOG = "/cuentas/ajustes/cuentas-y-categorias";

/** Una cuenta o una categoría que ya existe, abierta desde la lista. */
const saved = (kind: "cuenta" | "categoría", name: string, isArchived = false) => ({
  path: CATALOG,
  ready: (page: Page) => page.getByRole("link", { name }),
  open: async (page: Page) => {
    await page.getByRole("link", { name }).click();
    const action = `${isArchived ? "Restaurar" : "Archivar"} ${kind}`;
    await expect(page.getByRole("button", { name: action })).toBeVisible();
  },
});

/** Manda el formulario como está y espera sus errores. */
const submitWithErrors = (submit: string, errors: string[]) => async (page: Page) => {
  await page.getByRole("button", { name: submit, exact: true }).click();
  for (const error of errors) await expect(page.getByText(error)).toBeVisible();
};

const NEW_ACCOUNT = { path: "/cuentas/ajustes/cuentas/nueva", ready: heading("Nueva cuenta") };
const NEW_CATEGORY = "/cuentas/ajustes/categorias/nueva";

const OTHER = { path: "/registrar/otro", ready: button("Punto decimal") };
const CAPTURE = { path: "/registrar", ready: button(/^Despensa/) };

/** Las pantallas de la tarjeta se abren desde Cuentas, sea cual sea el estado en que quedó su corte. */
export const CARD = {
  path: "/cuentas",
  ready: (page: Page) => page.getByRole("link", { name: /Azul/ }),
};
export const openCard = async (page: Page, link?: RegExp) => {
  await page.getByRole("link", { name: /Azul/ }).click();
  await expect(page.getByText(/^(Debes en total|Saldo a tu favor)$/)).toBeVisible();
  if (!link) return;
  await page.getByRole("link", { name: link }).click();
  await expect(page.getByRole("button", { name: "Punto decimal" })).toBeVisible();
};
const COMPARE = /^Corte del/;
/** Tan lejos de lo registrado que sirven con cualquier dato. Las capturas las cambian por unas creíbles. */
export const AMOUNTS = { more: "99999", less: "1", cash: "1" };
/** Compara el corte con un monto en pesos, para no depender de cómo quedó en otra prueba. */
const compareCard = async (page: Page, amount: string) => {
  await openCard(page, COMPARE);
  await page.keyboard.type(amount);
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
};
/** El banco pide más de lo que se haya pagado: siempre queda algo por pagar. */
const openPayment = async (page: Page) => {
  await compareCard(page, AMOUNTS.more);
  await page.getByRole("link", { name: "Ya la pagué" }).click();
  await expect(page.getByRole("heading", { name: "¿Cuánto pagaste?" })).toBeVisible();
};

/** El cierre se abre desde Cuentas, y ahí el efectivo, haya respondido o no otra prueba. */
export const CLOSING = {
  path: "/cuentas",
  ready: (page: Page) => page.getByRole("link", { name: "Cerrar mes" }),
};
const openClosingAccount = async (page: Page, name: RegExp) => {
  await CLOSING.ready(page).click();
  await openSheet(/cuentas cuadran$/)(page);
  await page.getByRole("dialog").getByRole("button", { name }).click();
};
const openCash = async (page: Page) => {
  await openClosingAccount(page, /^Efectivo/);
  const change = page.getByRole("button", { name: "Cambiar" });
  const point = page.getByRole("button", { name: "Punto decimal" });
  await expect(change.or(point)).toBeVisible();
  if (await change.isVisible()) await change.click();
  await expect(point).toBeVisible();
};
const answerCash = async (page: Page) => {
  await openCash(page);
  await page.keyboard.type(AMOUNTS.cash);
  await page.getByRole("button", { name: "Comprobar" }).click();
  await expect(page.getByRole("button", { name: "Ver los que no marqué" })).toBeVisible();
  // Mientras se vuelve a comprobar están deshabilitados, y así no se pueden tocar.
  await expect(page.getByRole("button", { name: /registrar un ajuste/ })).toBeEnabled();
};

/** Una pista que no depende de los movimientos que dejaron otras pruebas. */
const YIELD_HINT: ClosingHint = {
  kind: "yield",
  movements: [],
  action: {
    type: "create_income",
    cents: 123_456,
    accountId: "00000000-0000-4000-8000-000000000001",
    categoryId: null,
    name: "Rendimiento",
    date: "2026-01-31",
  },
  usualCents: 50_000,
  unusual: true,
};
/** El mes por cerrar, como si ya estuviera cerrado. */
export const openClosedMonth = async (page: Page) => {
  const path = (await CLOSING.ready(page).getAttribute("href")) ?? "";
  const [month = ""] = /\d{4}-\d\d/.exec(path) ?? [];
  const closed = { month, closedAt: 1 };
  await changeResponse(page, /\/closings$/, () => ({ closings: [closed] }));
  await changeResponse(page, /\/closings\/\d{4}-\d\d$/, (body) => ({ ...body, ...closed }));
  await page.goto(path);
  await expect(page.getByRole("button", { name: /^Reabrir / })).toBeVisible();
};

export const ASSISTANTS = "/cuentas/ajustes/asistentes";
const CONNECT = { path: `${ASSISTANTS}/conectar`, ready: heading("Conectar asistente") };
/** Un nombre sin espacios donde partirlo, del largo máximo. */
const LONG_NAME = "Asistente".padEnd(60, "o");
/** Cambia al asistente sembrado, sin guardarlo. */
const showAssistant = (page: Page, changes: object) =>
  changeResponse(page, /\/assistants$/, (body) => ({
    assistants: (body as { assistants: object[] }).assistants.map((one) => ({
      ...one,
      ...changes,
    })),
  }));
/** Enseña un token inventado, sin dar de alta a nadie. */
const seeToken = async (page: Page) => {
  await page.route(/\/api\/v1\/assistants$/, (route) =>
    route.fulfill({ status: 201, json: { assistant: {}, token: `ftmcp_${"x".repeat(43)}` } }),
  );
  await page.getByLabel("Nombre").fill("Claude");
  await page.getByRole("button", { name: "Conectar", exact: true }).click();
  await expect(page.getByText(/^ftmcp_/)).toBeVisible();
};
const openAssistant = async (page: Page) => {
  await page.getByRole("link", { name: /^Claude/ }).click();
  await expect(page.getByRole("button", { name: "Desconectar" })).toBeVisible();
};
/** La lista, con el asistente sembrado en otro estado. `seen` es lo que solo se ve en ese estado. */
const showingAssistant = (changes: object, seen: string | RegExp) => ({
  path: ASSISTANTS,
  mock: (page: Page) => showAssistant(page, changes),
  ready: (page: Page) => page.getByText(seen, { exact: true }),
});
/** Abre al asistente y espera lo que solo se ve en su estado. */
const followClaude = (seen: string | RegExp) => async (page: Page) => {
  await page.getByRole("link", { name: /^Claude/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Claude" })).toBeVisible();
  await expect(page.getByText(seen, { exact: true })).toBeVisible();
};
const openChangeToken = async (page: Page) => {
  await openAssistant(page);
  await page.getByRole("link", { name: "Cambiar token" }).click();
  await expect(page.getByLabel("Caducidad")).toBeVisible();
};
/** Enseña un token inventado, sin cambiar el del asistente sembrado. */
const seeNewToken = async (page: Page) => {
  await openChangeToken(page);
  await page.route(/\/token$/, (route) =>
    route.fulfill({ json: { assistant: {}, token: `ftmcp_${"x".repeat(43)}` } }),
  );
  await openSheet("Cambiar token")(page);
  await page.getByRole("dialog").getByRole("button", { name: "Cambiar token" }).click();
  await expect(page.getByText(/^ftmcp_/)).toBeVisible();
};
const DAY = 86_400_000;
const EXPIRED = showingAssistant(
  { expiresInDays: 90, expiresAt: Date.now() - DAY },
  "Token caducado",
);
const EXPIRES_SOON = /^Caduca en \d días$/;
const EXPIRING = showingAssistant(
  { expiresInDays: 90, expiresAt: Date.now() + 3 * DAY },
  EXPIRES_SOON,
);
const DISCONNECTED = showingAssistant({ revokedAt: Date.now() - DAY }, "Desconectados");
const followDisconnected = followClaude("Este asistente ya está desconectado");
const CLAUDE_LISTED = { path: ASSISTANTS, ready: (page: Page) => page.getByRole("switch") };
export const HISTORY = {
  path: `${ASSISTANTS}/historial`,
  ready: (page: Page) => page.getByRole("button", { name: /^Deshacer/ }).first(),
};

export const PASSKEYS = "/tu/passkeys";
const SAVED_PASSKEYS = [
  {
    id: randomUUID(),
    provider: "Contraseñas de Apple",
    device: "iPhone",
    createdAt: Date.now() - DAY,
  },
  { id: randomUUID(), provider: "1Password", device: "Mac", createdAt: Date.now() },
];
/** Con esa cantidad de passkeys, que solo existen en esta prueba. */
const showingPasskeys = (count: number) => ({
  path: PASSKEYS,
  mock: (page: Page) =>
    changeResponse(page, /\/api\/v1\/passkeys$/, () => ({
      passkeys: SAVED_PASSKEYS.slice(0, count),
    })),
  ready: button("Nueva passkey"),
});
/** Contesta con ese error al pedir las opciones, que es lo primero que hace el botón. */
const failWithPasskey =
  (path: string, name: string, status: number, code: string, message: string) =>
  async (page: Page) => {
    await page.route(`**/api/v1${path}/options`, (route) =>
      route.fulfill({ status, json: { error: { code, message } } }),
    );
    await page.getByRole("button", { name }).click();
    await expect(page.getByRole("dialog").or(page.getByRole("alert"))).toBeVisible();
  };

/** Un mes terminado: trae promedios y todas sus categorías. */
const MONTH: Screen = {
  name: "Mes",
  path: "/mes",
  ready: button("Mes anterior"),
  open: async (page) => {
    await page.getByRole("button", { name: "Mes anterior" }).click();
    await expect(page.getByText(/en promedio$/).first()).toBeVisible();
  },
};

const QUEUE = { path: "/registrar", ready: button(/^Celular/) };
/** Registra el Celular sin que llegue a la base. */
const queuePhone = async (page: Page) => {
  await answerRecords(page, 503, "unavailable", "No disponible.");
  await page.getByRole("button", { name: /^Celular/ }).click();
  await expect(page.getByRole("button", { name: "1 por enviar." })).toBeVisible();
};
/** Se vence la sesión con un movimiento sin enviar en el teléfono. */
export const LOGIN_WITH_UNSENT: Screen = {
  name: "Iniciar sesión con algo por enviar",
  ...QUEUE,
  open: async (page) => {
    await queuePhone(page);
    // La sesión vence: la siguiente petición ya no la acepta.
    await page.context().clearCookies();
    await page.goto("/registrar");
    await expect(page.getByText(/^Hay 1 movimiento por enviar/)).toBeVisible();
  },
};
/** El servidor ya no lo acepta, y se abre la lista que lo dice. */
const openRejected = async (page: Page) => {
  await queuePhone(page);
  await answerRecords(page, 409, "month_closed", "Ese mes ya está cerrado.");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await openSheet("1 no se pudo enviar.")(page);
};
const openRejectedPhone = async (page: Page) => {
  await openRejected(page);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Celular/ })
    .click();
  await expect(page.getByRole("button", { name: "Corregir" })).toBeVisible();
};
/** De Registrar a Cuentas, sin recargar. */
const goToAccounts = async (page: Page) => {
  await page.getByRole("link", { name: "Cuentas" }).click();
  await expect(page.getByRole("link", { name: "No incluye 1 por enviar." })).toBeVisible();
};

const SETTINGS = { path: "/cuentas/ajustes", ready: button("Cerrar sesión") };
const PHOTO = "Editar foto";

/** En Preferencias, con una foto que solo existe en esta prueba, abre su menú. */
async function openPhotoMenu(page: Page) {
  await showPhoto(page, await drawVerticalPhoto(page));
  await page.reload();
  await expect(page.getByRole("button", { name: PHOTO }).locator("img")).toBeVisible();
  await openSheet(PHOTO)(page);
}

const PHOTO_SCREENS: Screen[] = [
  { name: "Menú de la foto, sin foto", ...SETTINGS, open: openSheet(PHOTO) },
  { name: "Menú de la foto, con foto", ...SETTINGS, open: openPhotoMenu },
  {
    name: "Pregunta antes de quitar la foto",
    ...SETTINGS,
    open: async (page) => {
      await openPhotoMenu(page);
      await page.getByRole("button", { name: "Quitar foto" }).click();
      await expect(page.getByRole("dialog", { name: "¿Quitar la foto?" })).toBeVisible();
    },
  },
];

const THEME: Screen = {
  name: "Apariencia",
  path: "/cuentas/ajustes/tema",
  ready: (page) => page.getByRole("radiogroup", { name: "Apariencia" }),
};

export const SCREENS: Screen[] = [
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
  { name: "Registrar con algo por enviar", ...QUEUE, open: queuePhone },
  { name: "Lo que no se pudo enviar", ...QUEUE, open: openRejected },
  { name: "Uno que no se pudo enviar", ...QUEUE, open: openRejectedPhone },
  {
    name: "Pregunta antes de quitar uno por enviar",
    ...QUEUE,
    open: async (page) => {
      await openRejectedPhone(page);
      await page.getByRole("button", { name: "Quitar" }).click();
      await expect(page.getByRole("button", { name: "Quitar gasto" })).toBeVisible();
    },
  },
  {
    name: "Corregir uno que no se pudo enviar",
    ...QUEUE,
    open: async (page) => {
      await openRejectedPhone(page);
      await page.getByRole("button", { name: "Corregir" }).click();
      await expect(page.getByRole("button", { name: "Punto decimal" })).toBeVisible();
    },
  },
  {
    name: "Confirmación de uno por enviar",
    ...CAPTURE,
    open: async (page) => {
      await answerRecords(page, 503, "unavailable", "No disponible.");
      await capture(page);
      await typeAmount(page);
      await page.getByRole("button", { name: "Guardar", exact: true }).click();
      // Los botones descansan un momento, para el segundo toque de un doble toque.
      await page.getByRole("button", { name: "Deshacer" }).click({ trial: true });
    },
  },
  {
    name: "Cuentas con algo por enviar",
    ...QUEUE,
    open: async (page) => {
      await queuePhone(page);
      await goToAccounts(page);
    },
  },
  {
    name: "Pregunta antes de cerrar sesión con algo por enviar",
    ...QUEUE,
    open: async (page) => {
      await queuePhone(page);
      await goToAccounts(page);
      await page.getByRole("link", { name: "Tú" }).click();
      await openSheet("Cerrar sesión")(page);
    },
  },
  LOGIN_WITH_UNSENT,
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
  {
    name: "Adelantar una plantilla",
    path: "/registrar/plantillas",
    ready: button(/^Seguro del departamento/),
    open: async (page) => {
      await page.getByRole("button", { name: "Opciones de Seguro del departamento" }).click();
      await page.getByRole("button", { name: "Registrar con otro monto o fecha" }).click();
      await expect(page.getByRole("button", { name: /^Es la del/ })).toBeVisible();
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
      await expect(page.getByRole("button", { name: "Borrar gasto" })).toBeVisible();
    },
  },
  {
    name: "Pregunta antes de borrar",
    path: "/movimientos",
    ready: (page) => page.getByRole("listitem").first(),
    open: async (page) => {
      await page.getByRole("listitem").filter({ hasText: "Restaurantes" }).first().click();
      await openSheet("Borrar gasto")(page);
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
    name: "Hoja de una cuenta",
    path: "/cuentas",
    ready: button(/^Nómina/),
    open: openSheet(/^Nómina/),
  },
  {
    name: "Pregunta antes de archivar una cuenta",
    path: "/cuentas",
    ready: button(/^Nómina/),
    open: async (page) => {
      await openSheet(/^Nómina/)(page);
      await openSheet(/^Archivar cuenta/)(page);
      await expect(page.getByRole("button", { name: "Cancelar" })).toBeFocused();
    },
  },
  { name: "Tarjeta", ...CARD, open: (page) => openCard(page) },
  { name: "Comparar el corte", ...CARD, open: (page) => openCard(page, COMPARE) },
  {
    name: "Fecha límite del corte",
    ...CARD,
    open: async (page) => {
      await openCard(page, COMPARE);
      await openSheet(/^Paga a más tardar el/)(page);
    },
  },
  {
    name: "Corte con pago mínimo",
    ...CARD,
    open: async (page) => {
      await openCard(page, COMPARE);
      await page.keyboard.type(AMOUNTS.more);
      await page.getByRole("button", { name: "Pago mínimo", exact: true }).click();
      await expect(page.getByRole("heading", { name: "¿Cuál es el pago mínimo?" })).toBeVisible();
      await page.keyboard.type("420");
      await button("Listo")(page).click();
      await expect(button("Pago mínimo de $420.00")(page)).toBeVisible();
    },
  },
  {
    name: "Pago mínimo del corte",
    ...CARD,
    open: async (page) => {
      await openCard(page, COMPARE);
      await page.keyboard.type(AMOUNTS.more);
      await page.getByRole("button", { name: "Pago mínimo", exact: true }).click();
      await expect(page.getByRole("heading", { name: "¿Cuál es el pago mínimo?" })).toBeVisible();
      for (const key of ["4", "2", "0"]) await button(key)(page).click();
    },
  },
  {
    name: "Compras en proceso",
    ...CARD,
    open: async (page) => {
      await compareCard(page, AMOUNTS.less);
      await expect(page.getByRole("button", { name: "No es ninguna" })).toBeVisible();
    },
  },
  {
    name: "Tarjeta comparada",
    ...CARD,
    open: async (page) => {
      await compareCard(page, AMOUNTS.more);
      await expect(page.getByRole("link", { name: "Registrar la que falta" })).toBeVisible();
    },
  },
  { name: "Límite de la tarjeta", ...CARD, open: (page) => openCard(page, /^Disponible/) },
  { name: "Pago de la tarjeta", ...CARD, open: openPayment },
  {
    name: "Cuenta del pago",
    ...CARD,
    open: async (page) => {
      await openPayment(page);
      await openSheet(/^Sale de:/)(page);
    },
  },
  { name: "Cierre", ...CLOSING, open: openCash },
  {
    name: "Cuentas del cierre",
    ...CLOSING,
    open: async (page) => {
      await openCash(page);
      await openSheet(/cuentas cuadran$/)(page);
    },
  },
  {
    name: "Diferencia en el cierre",
    ...CLOSING,
    open: async (page) => {
      await answerCash(page);
      await page.getByRole("button", { name: "Ver los que no marqué" }).click();
      await expect(page.getByRole("link", { name: /^Corregir/ }).first()).toBeVisible();
    },
  },
  {
    name: "Ajuste en el cierre",
    ...CLOSING,
    open: async (page) => {
      await answerCash(page);
      await openSheet(/registrar un ajuste/)(page);
    },
  },
  {
    name: "Pista en el cierre",
    ...CLOSING,
    open: async (page) => {
      await simulateAnswers(page, [YIELD_HINT]);
      await answerCash(page);
      await expect(page.getByRole("region", { name: "Una pista" })).toBeVisible();
    },
  },
  {
    name: "Tarjeta sin límite en el cierre",
    ...CLOSING,
    open: async (page) => {
      await changeResponse(page, /\/cards\/[\da-f-]+(\?.*)?$/, (body) => ({
        ...body,
        limitCents: null,
      }));
      await openClosingAccount(page, /^Tarjeta Azul/);
      await expect(page.getByRole("button", { name: "Capturar el límite" })).toBeVisible();
    },
  },
  { name: "Mes cerrado", ...CLOSING, open: openClosedMonth },
  {
    name: "Reabrir el mes",
    ...CLOSING,
    open: async (page) => {
      await openClosedMonth(page);
      await openSheet(/^Reabrir /)(page);
    },
  },
  { name: "Preferencias", ...SETTINGS },
  {
    name: "Preferencias con un asistente conectado",
    path: SETTINGS.path,
    ready: (page) => page.getByRole("link", { name: /^Asistentes 1 conectado/ }),
  },
  ...PHOTO_SCREENS,
  { name: "Pregunta antes de cerrar sesión", ...SETTINGS, open: openSheet("Cerrar sesión") },
  THEME,
  {
    name: "Notificaciones",
    path: "/cuentas/ajustes/notificaciones",
    ready: (page) => page.getByRole("switch", { name: "Cierre de mes" }),
  },
  {
    name: "Cuentas y categorías",
    path: CATALOG,
    ready: heading("Archivadas"),
  },
  { name: "Asistentes", path: ASSISTANTS, ready: (page) => page.getByRole("switch") },
  {
    name: "Asistentes con un nombre larguísimo",
    ...showingAssistant({ name: LONG_NAME }, LONG_NAME),
  },
  {
    name: "Permiso para registrar",
    ...showingAssistant({ canRecord: false }, "Solo lectura"),
    open: async (page) => {
      await page.getByRole("switch").click();
      await expect(page.getByRole("dialog")).toBeVisible();
    },
  },
  { name: "Conectar asistente", ...CONNECT },
  {
    name: "Conectar asistente con errores",
    ...CONNECT,
    open: submitWithErrors("Conectar", ["Escribe un nombre."]),
  },
  { name: "Token del asistente", ...CONNECT, open: seeToken },
  {
    name: "Pregunta antes de salir sin el token",
    ...CONNECT,
    open: async (page) => {
      await seeToken(page);
      await openSheet("Listo")(page);
    },
  },
  {
    name: "Asistente",
    path: ASSISTANTS,
    ready: (page) => page.getByRole("switch"),
    open: openAssistant,
  },
  {
    name: "Pregunta antes de desconectar",
    path: ASSISTANTS,
    ready: (page) => page.getByRole("switch"),
    open: async (page) => {
      await openAssistant(page);
      await openSheet("Desconectar")(page);
    },
  },
  { name: "Asistentes con el token caducado", ...EXPIRED },
  { name: "Asistente que caduca pronto", ...EXPIRING, open: followClaude(EXPIRES_SOON) },
  { name: "Asistente con el token caducado", ...EXPIRED, open: followClaude(/^Caducó /) },
  { name: "Cambiar token", ...CLAUDE_LISTED, open: openChangeToken },
  {
    name: "Pregunta antes de cambiar el token",
    ...CLAUDE_LISTED,
    open: async (page) => {
      await openChangeToken(page);
      await openSheet("Cambiar token")(page);
    },
  },
  { name: "Token nuevo del asistente", ...CLAUDE_LISTED, open: seeNewToken },
  { name: "Asistentes desconectados", ...DISCONNECTED },
  { name: "Asistente desconectado", ...DISCONNECTED, open: followDisconnected },
  {
    name: "Pregunta antes de eliminar un asistente",
    ...DISCONNECTED,
    open: async (page) => {
      await followDisconnected(page);
      await openSheet("Eliminar")(page);
    },
  },
  { name: "Lo que han hecho los asistentes", ...HISTORY },
  { name: "Passkeys", ...showingPasskeys(2) },
  { name: "Una sola passkey", ...showingPasskeys(1) },
  {
    name: "Pregunta antes de cerrar sesión con passkeys",
    ...showingPasskeys(2),
    ...SETTINGS,
    ready: (page) => page.getByRole("link", { name: /^Passkeys 2/ }),
    open: openSheet("Cerrar sesión"),
  },
  {
    name: "Pregunta antes de eliminar una passkey",
    ...showingPasskeys(2),
    open: openSheet("Eliminar 1Password"),
  },
  {
    name: "Volver a entrar para crear una passkey",
    ...showingPasskeys(2),
    open: failWithPasskey(
      "/passkeys",
      "Nueva passkey",
      403,
      "session_not_fresh",
      "Vuelve a entrar para crear una passkey.",
    ),
  },
  {
    name: "Pregunta antes de deshacer",
    ...HISTORY,
    open: async (page) => {
      await page.getByRole("button", { name: "Deshacer Comida corrida" }).first().click();
      await expect(page.getByRole("dialog")).toBeVisible();
    },
  },
  { name: "Cuenta nueva", ...NEW_ACCOUNT },
  {
    name: "Cuenta nueva con errores",
    ...NEW_ACCOUNT,
    open: async (page) => {
      await page.getByLabel("Saldo inicial").fill("mil");
      await page.getByLabel("En esta fecha").fill("");
      await submitWithErrors("Guardar", [
        "Escribe un nombre.",
        "Escribe un monto",
        "Elige una fecha.",
      ])(page);
    },
  },
  {
    name: "Tarjeta de crédito nueva",
    ...NEW_ACCOUNT,
    open: async (page) => {
      await page.getByLabel("Tipo").selectOption("Tarjeta de crédito");
      await page.getByLabel("Lo que debías").fill("-250");
      await expect(page.getByText("saldo a tu favor")).toBeVisible();
    },
  },
  { name: "Cuenta", ...saved("cuenta", "Inversión a plazo") },
  { name: "Tarjeta de crédito", ...saved("cuenta", "Tarjeta Azul") },
  { name: "Cuenta archivada", ...saved("cuenta", "Ahorro anterior", true) },
  {
    name: "Categoría de gasto nueva",
    path: `${NEW_CATEGORY}?kind=expense`,
    ready: heading("Nueva categoría de gasto"),
  },
  {
    name: "Categoría nueva con errores",
    path: `${NEW_CATEGORY}?kind=expense`,
    ready: heading("Nueva categoría de gasto"),
    open: submitWithErrors("Guardar", ["Escribe un nombre."]),
  },
  {
    name: "Categoría de ingreso nueva",
    path: `${NEW_CATEGORY}?kind=income`,
    ready: heading("Nueva categoría de ingreso"),
  },
  { name: "Categoría de gasto", ...saved("categoría", "Regalos y celebraciones familiares") },
  { name: "Categoría de ingreso", ...saved("categoría", "Sueldo") },
  { name: "Categoría archivada", ...saved("categoría", "Gimnasio", true) },
  MONTH,
  { ...MONTH, name: "Elegir el mes", open: openSheet(/ de \d{4}$/) },
  {
    name: "Elegir el mes o el año al buscar",
    path: "/movimientos/buscar?q=super",
    ready: button("Mes anterior"),
    open: openSheet(/ de \d{4}$/),
  },
  {
    name: "Un año al buscar",
    path: "/movimientos/buscar?q=super&ver=anio",
    ready: button("Año anterior"),
  },
];

/** El monto de la computadora: un campo en su fila, no el teclado. */
const amountField = (label: string) => (page: Page) => page.getByRole("textbox", { name: label });
const openCardForm = (link: RegExp, amount: string) => async (page: Page) => {
  await openCard(page);
  await page.getByRole("link", { name: link }).click();
  await expect(amountField(amount)(page)).toBeVisible();
};
const compareOnDesktop = async (page: Page, amount: string) => {
  await openCardForm(COMPARE, "Monto")(page);
  await amountField("Monto")(page).fill(amount);
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
};
const OTHER_ON_DESKTOP = { path: "/registrar/otro", ready: heading("Nuevo movimiento") };

/** Los formularios comparten columna, barra y pie. */
export const DESKTOP_FORMS: Screen[] = [
  { name: "Nuevo movimiento", ...OTHER_ON_DESKTOP },
  {
    name: "Capturar",
    ...CAPTURE,
    open: async (page) => {
      await page.getByRole("button", { name: /^Despensa/ }).click();
      await expect(amountField("Monto")(page)).toBeVisible();
    },
  },
  { name: "Límite de la tarjeta", ...CARD, open: openCardForm(/^Disponible/, "Nuevo límite") },
  { name: "Comparar el corte", ...CARD, open: openCardForm(COMPARE, "Monto") },
  {
    name: "Corte con pago mínimo",
    ...CARD,
    open: async (page) => {
      await openCardForm(COMPARE, "Monto")(page);
      await page.getByLabel("Pago mínimo").fill("420");
      await page.getByLabel("Monto").fill(AMOUNTS.more);
    },
  },
  {
    name: "Pago de la tarjeta",
    ...CARD,
    open: async (page) => {
      await compareOnDesktop(page, AMOUNTS.more);
      await page.getByRole("link", { name: "Ya la pagué" }).click();
      await expect(page.getByRole("heading", { name: /^Pago de / })).toBeVisible();
    },
  },
  { name: "Cuenta nueva", ...NEW_ACCOUNT },
  { name: "Cuenta", ...saved("cuenta", "Inversión a plazo") },
  {
    name: "Plantilla nueva",
    path: "/registrar/plantillas/nueva",
    ready: heading("Nueva plantilla"),
  },
  {
    name: "Categoría nueva",
    path: `${NEW_CATEGORY}?kind=expense`,
    ready: heading("Nueva categoría"),
  },
  { name: "Conectar asistente", ...CONNECT },
  { name: "Asistente", ...CLAUDE_LISTED, open: openAssistant },
  { name: "Cambiar token", ...CLAUDE_LISTED, open: openChangeToken },
];

const totalReady = (page: Page) => page.getByRole("button", { name: /^Descargar .+ de \d{4}$/ });

/** Lo que cambia en la computadora. Lo demás se mide en el teléfono. */
export const DESKTOP_SCREENS: Screen[] = [
  MONTH,
  { name: "Movimientos en tabla", path: "/movimientos", ready: totalReady },
  {
    name: "Un año en tabla",
    path: "/movimientos?ver=anio",
    ready: (page) => page.getByRole("table", { name: /^Meses de/ }),
  },
  {
    name: "Buscar en tabla",
    path: "/movimientos",
    ready: totalReady,
    open: async (page) => {
      await page.getByRole("searchbox").fill("súper");
      await expect(page.getByRole("button", { name: /^Descargar «súper»/ })).toBeVisible();
    },
  },
  {
    name: "Elegir el mes o el año en tabla",
    path: "/movimientos",
    ready: totalReady,
    open: async (page) => {
      await page
        .getByRole("group", { name: "Periodo" })
        .getByRole("button", { name: / de \d{4}$/ })
        .click();
      await expect(page.getByRole("dialog")).toBeVisible();
    },
  },
  { name: "Cuentas", path: "/cuentas", ready: button(/^Nómina/) },
  { name: "Tarjeta", ...CARD, open: (page) => openCard(page) },
  { name: "Registrar", path: "/registrar", ready: button(/^Celular/) },
  { name: "Preferencias", ...SETTINGS },
  ...PHOTO_SCREENS,
  THEME,
  { name: "Passkeys", ...showingPasskeys(2) },
  ...DESKTOP_FORMS,
  { name: "Tipo en Nuevo movimiento", ...OTHER_ON_DESKTOP, open: openSheet(/^Tipo/) },
  {
    name: "Compras en proceso",
    ...CARD,
    open: async (page) => {
      await compareOnDesktop(page, AMOUNTS.less);
      await expect(page.getByRole("heading", { name: "Compras en proceso" })).toBeVisible();
    },
  },
  { name: "Token del asistente", ...CONNECT, open: seeToken },
];

export const SUBMIT = /^(Guardar|Conectar|Cambiar token)$/;
export const WITH_PASSKEY = "Entrar con passkey";
export const LOGIN = { path: "/login", ready: button(WITH_PASSKEY) };

/** De la portada del inicio de sesión al formulario de la contraseña. */
export const openPassword = async (page: Page) => {
  await page.getByRole("button", { name: "Entrar con contraseña" }).click();
  await expect(page.getByLabel("Correo")).toBeFocused();
};
const withoutPasskeys = (page: Page) =>
  page.addInitScript(() => Reflect.deleteProperty(window, "PublicKeyCredential"));

/** Se miden sin sesión: con ella abierta, `/login` lleva a Registrar. */
export const SIGNED_OUT_SCREENS: Screen[] = [
  { name: "Iniciar sesión", ...LOGIN },
  {
    name: "Iniciar sesión con errores",
    ...LOGIN,
    open: async (page) => {
      await openPassword(page);
      await submitWithErrors("Entrar", ["Escribe tu correo.", "Escribe tu contraseña."])(page);
    },
  },
  { name: "Iniciar sesión con contraseña", ...LOGIN, open: openPassword },
  {
    name: "Iniciar sesión en un navegador sin passkeys",
    path: "/login",
    mock: withoutPasskeys,
    ready: heading("Inicia sesión"),
  },
  {
    name: "Iniciar sesión con una passkey que falla",
    ...LOGIN,
    open: failWithPasskey(
      "/auth/passkey",
      WITH_PASSKEY,
      401,
      "passkey_rejected",
      "No se usó la passkey. Vuelve a intentar.",
    ),
  },
  {
    name: "Iniciar sesión con la contraseña de una cuenta con passkeys",
    ...LOGIN,
    open: async (page) => {
      const code = "passkey_required";
      const message = "Ahora entras con passkey.";
      await page.route("**/api/v1/auth/sign-in/email", (route) =>
        route.fulfill({ status: 403, json: { error: { code, message } } }),
      );
      await openPassword(page);
      await page.getByLabel("Correo").fill("prueba@example.com");
      await page.getByLabel("Contraseña").fill("clave-de-prueba");
      await page.getByRole("button", { name: "Entrar", exact: true }).click();
      await expect(page.getByRole("alert")).toHaveText(message);
    },
  },
];

export async function openScreen(page: Page, { path, mock, ready, open }: Screen) {
  await mock?.(page);
  await page.goto(path);
  await expect(ready(page)).toBeVisible();
  await open?.(page);
}
