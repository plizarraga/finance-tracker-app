import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { localDate } from "contract";

const post = async (page: Page, path: string, data?: object) => {
  const { origin } = new URL(page.url());
  const response = await page.request.post(`${origin}/api/v1${path}`, {
    headers: { origin },
    ...(data && { data }),
  });
  expect(response.ok()).toBe(true);
};

/** Crea una categoría de gasto como si fuera desde otro teléfono. La página ya debe estar abierta. */
export async function createCategory(page: Page, name: string): Promise<string> {
  const id = randomUUID();
  await post(page, "/categories", { id, name, kind: "expense" });
  return id;
}

export const archiveCategory = (page: Page, id: string) => post(page, `/categories/${id}/archive`);

/** Los movimientos de hoy que hay en la base. No pasa por la página: contesta aunque ella no tenga red. */
export async function readMovementIds(page: Page): Promise<string[]> {
  const response = await page.request.get(
    `${new URL(page.url()).origin}/api/v1/movements?limit=100&from=${localDate(new Date())}`,
  );
  expect(response.ok()).toBe(true);
  const { movements } = (await response.json()) as { movements: { id: string }[] };
  return movements.map(({ id }) => id);
}

export async function deleteMovement(page: Page, id: string) {
  const { origin } = new URL(page.url());
  const response = await page.request.delete(`${origin}/api/v1/movements/${id}`, {
    headers: { origin },
  });
  expect(response.ok()).toBe(true);
}

export async function removePhoto(page: Page) {
  const { origin } = new URL(page.url());
  const response = await page.request.delete(`${origin}/api/v1/profile/photo`, {
    headers: { origin },
  });
  expect(response.ok()).toBe(true);
}

/** Deja los avisos como al empezar: el de cierre de mes encendido y este dispositivo sin ellos. */
export async function restoreNotifications(page: Page) {
  const { origin } = new URL(page.url());
  const url = `${origin}/api/v1/notifications`;
  const headers = { origin };
  const saved = await page.request.patch(`${url}/preferences`, {
    headers,
    data: { monthClosing: true },
  });
  expect(saved.ok()).toBe(true);
  const removed = await page.request.delete(`${url}/device`, { headers });
  expect(removed.ok()).toBe(true);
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
