import { randomUUID } from "node:crypto";
import { expect, type Page, type Route, test } from "@playwright/test";
import {
  type Category,
  lastFinishedMonth,
  localDate,
  type Movement,
  type Template,
} from "contract";

/**
 * Llama a la API con la sesión de la prueba. No pasa por la página: contesta aunque ella no tenga red o no se haya
 * abierto.
 */
async function send(page: Page, method: string, path: string, data?: object) {
  const origin = test.info().project.use.baseURL ?? "";
  const response = await page.request.fetch(`${origin}/api/v1${path}`, {
    method,
    headers: { origin },
    ...(data && { data }),
  });
  expect(response.ok(), `${method} ${path}`).toBe(true);
  return response;
}

export const read = async <Body>(page: Page, path: string) =>
  (await (await send(page, "GET", path)).json()) as Body;
export const post = (page: Page, path: string, data?: object) => send(page, "POST", path, data);
export const remove = (page: Page, path: string) => send(page, "DELETE", path);

/** Crea una categoría de gasto como si fuera desde otro teléfono. */
export async function createCategory(page: Page, name: string): Promise<string> {
  const id = randomUUID();
  await post(page, "/categories", { id, name, kind: "expense" });
  return id;
}

export const archiveCategory = (page: Page, id: string) => post(page, `/categories/${id}/archive`);

/** Los del mes pasado y este: ninguna prueba escribe en otros. */
async function readMovements(page: Page): Promise<Movement[]> {
  const from = `${lastFinishedMonth(localDate(new Date()))}-01`;
  const { movements, nextCursor } = await read<{
    movements: Movement[];
    nextCursor: string | null;
  }>(page, `/movements?limit=100&from=${from}`);
  // Con otra página, lo que falte aquí parecería borrado.
  if (nextCursor !== null)
    throw new Error("Hay más de 100 movimientos: rememberData no los ve todos.");
  return movements;
}

export const readMovementIds = async (page: Page) =>
  (await readMovements(page)).map(({ id }) => id);

const readTemplates = async (page: Page) =>
  (await read<{ templates: Template[] }>(page, "/templates")).templates;
const readCategories = async (page: Page) =>
  (await read<{ categories: Category[] }>(page, "/categories")).categories;

/** Lo que solo lee sigue su camino; lo que guarda no sale. */
export const abortWrite = (route: Route) =>
  route.request().method() === "GET" ? route.fallback() : route.abort();

/**
 * La app ya no guarda nada más: lo que iba en camino termina, y lo que intente después, como la cola del teléfono, no
 * sale. Va antes de restaurar: si no, algo se podría guardar cuando ya se limpió.
 */
async function stopWriting(page: Page) {
  await page.route("**/api/**", abortWrite);
  const writes = (await page.requests()).filter((request) => request.method() !== "GET");
  await Promise.all(writes.map((request) => request.response()));
}

type Restore = () => Promise<void>;

/** Antes de cada prueba corre `remember`, y después, falle o no, lo que devolvió: deja la base, que comparten todas, como estaba. */
export function restoreAfterEach(remember: (page: Page) => Promise<Restore>) {
  let restore: Restore | undefined;
  test.beforeEach(async ({ page }) => {
    // Si `remember` falla, no queda el de la prueba anterior.
    restore = undefined;
    restore = await remember(page);
  });
  test.afterEach(async ({ page }) => {
    if (!restore) return;
    await stopWriting(page);
    await restore();
  });
}

/** Las altas no aceptan los campos vacíos que sí vienen al leer. */
const withoutNulls = (row: object) =>
  Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null));

/**
 * Recuerda los movimientos, las plantillas y las categorías, para `restoreAfterEach`. Borra los movimientos nuevos,
 * repone los borrados y regresa las plantillas que cambiaron; no ve un movimiento editado ni una plantilla nueva. Una
 * categoría no se puede borrar: se archiva y suelta su nombre, para poder repetir la prueba.
 */
export async function rememberData(page: Page): Promise<Restore> {
  const movements = await readMovements(page);
  const templates = await readTemplates(page);
  const categories = await readCategories(page);
  return async () => {
    const saved = await readMovementIds(page);
    for (const id of saved) {
      if (!movements.some((movement) => movement.id === id)) await remove(page, `/movements/${id}`);
    }
    for (const { source: _, createdAt: _created, updatedAt: _updated, ...movement } of movements) {
      if (saved.includes(movement.id)) continue;
      await post(page, "/movements", { ...withoutNulls(movement), restore: true });
    }

    // Editarla no regresa cuándo se usó, que decide su lugar en la lista. Volver a darla de alta, sí.
    const current = await readTemplates(page);
    for (const template of templates) {
      const now = current.find(({ id }) => id === template.id);
      if (JSON.stringify(now) === JSON.stringify(template)) continue;
      await remove(page, `/templates/${template.id}`);
      await post(page, "/templates", { ...withoutNulls(template), restore: true });
    }

    for (const { id } of await readCategories(page)) {
      if (categories.some((category) => category.id === id)) continue;
      await archiveCategory(page, id);
      await send(page, "PATCH", `/categories/${id}`, { name: id });
    }
  };
}

export const removePhoto = (page: Page) => remove(page, "/profile/photo");

/** Deja los avisos como al empezar: el de cierre de mes encendido y este dispositivo sin ellos. */
export async function restoreNotifications(page: Page) {
  await send(page, "PATCH", "/notifications/preferences", { monthClosing: true });
  await remove(page, "/notifications/device");
}

/** Hace como si la persona ya tuviera esa foto, sin guardarla. */
export const showPhoto = (page: Page, body: Buffer) =>
  page.route("**/api/v1/profile/photo", (route) =>
    route.fulfill({ contentType: "image/jpeg", body }),
  );

/** Cambia lo que contesta la API en esas rutas, sin tocar lo guardado: las pruebas comparten la base. */
export const changeResponse = (page: Page, url: RegExp, change: (body: object) => object) =>
  page.route(url, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: change((await response.json()) as object) });
  });

/** La primera petición que crea un movimiento sí llega, pero su respuesta se pierde. Da los `id` que se mandan. */
export async function loseFirstResponse(page: Page): Promise<string[]> {
  const ids: string[] = [];
  await page.route("**/api/v1/movements", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    ids.push((route.request().postDataJSON() as { id: string }).id);
    if (ids.length > 1) return route.continue();
    await route.fetch();
    await route.abort();
  });
  return ids;
}

/** Contesta a las altas de movimientos sin que lleguen a la base. */
export const answerRecords = (page: Page, status: number, code: string, message: string) =>
  page.route("**/api/v1/movements", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({ status, json: { error: { code, message } } })
      : route.fallback(),
  );
