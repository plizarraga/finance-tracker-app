import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";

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
