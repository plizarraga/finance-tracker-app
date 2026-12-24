import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { readBrowserStorage } from "../support/browser-storage.ts";
import { callTool } from "../support/mcp.ts";

const NAME = "Asistente de prueba";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

const readToken = async (page: Page) => (await page.getByText(/^ftmcp_/).textContent()) ?? "";

/** Desde Preferencias, conecta un asistente. Da el token que se ve en pantalla. */
async function connect(page: Page): Promise<string> {
  await page.goto("/cuentas/ajustes");
  await page.getByRole("link", { name: "Asistentes" }).click();
  await page.getByRole("link", { name: "Conectar otro" }).click();
  await page.getByLabel("Nombre").fill(NAME);
  await button(page, "Conectar").click();
  return readToken(page);
}

test("conecta un asistente, lo deja registrar, deshace lo que hizo, le cambia el token y lo elimina", async ({
  page,
  context,
}) => {
  test.setTimeout(90_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const logs: string[] = [];
  page.on("console", (message) => logs.push(message.text()));

  // El token se ve una vez y no se queda en el navegador.
  const token = await connect(page);
  const { origin } = new URL(page.url());
  await expect(page.getByText(`${origin}/mcp`)).toBeVisible();

  // Abrir Claude en otra pestaña no pregunta ni quita el token de la vista; salir sin copiarlo sí pregunta.
  await context.route("https://claude.ai/**", (route) => route.fulfill({ body: "Claude" }));
  const opened = context.waitForEvent("page");
  await page.getByRole("link", { name: /^Abrir conectores/ }).click();
  const claude = await opened;
  await expect(claude).toHaveURL("https://claude.ai/customize/connectors");
  await claude.close();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(token)).toBeVisible();
  await button(page, "Listo").click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();

  await button(page, "Copiar valor de Authorization").click();
  await expect(button(page, "Copiado: valor de Authorization")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`Bearer ${token}`);
  expect(page.url()).not.toContain(token);
  await button(page, "Listo").click();
  const permission = page.getByRole("switch", { name: `${NAME} puede escribir` });
  await expect(permission).not.toBeChecked();
  expect(await readBrowserStorage(page)).not.toContain(token);
  expect(logs.join("\n")).not.toContain(token);

  // Empieza en solo lectura.
  const { accounts } = (await callTool(origin, token, "list_accounts")).reply;
  const { categories } = (await callTool(origin, token, "list_categories")).reply;
  const expense = {
    idempotency_key: randomUUID(),
    name: "Pan de prueba",
    amount: "43.50",
    account_id: accounts?.find(({ name }) => name === "Efectivo")?.id,
    category_id: categories?.find(({ name }) => name === "Restaurantes")?.id,
  };
  const refused = await callTool(origin, token, "record_expense", expense);
  expect(refused.reply.error).toBeDefined();

  await permission.click();
  await button(page, "Dejar que escriba").click();
  await expect(permission).toBeChecked();
  const recorded = await callTool(origin, token, "record_expense", expense);
  expect(recorded.reply.summary).toContain("Guardado: Pan de prueba");

  // La persona ve lo que registró y lo deshace.
  await page.getByRole("link", { name: "Lo que han hecho" }).click();
  const change = page.getByRole("listitem").filter({ hasText: "Pan de prueba" });
  await expect(change).toContainText(`${NAME} registró`);
  await button(page, "Deshacer Pan de prueba").click();
  await button(page, "Borrar gasto").click();
  await expect(change).toContainText("Deshecho");
  await page.goto("/movimientos");
  await expect(page.getByRole("listitem").first()).toBeVisible();
  await expect(page.getByText("Pan de prueba")).toHaveCount(0);

  // Con el token cambiado solo entra el nuevo.
  await page.goto("/cuentas/ajustes/asistentes");
  await page.getByRole("link", { name: NAME }).click();
  await page.getByRole("link", { name: "Cambiar token" }).click();
  await expect(page.getByLabel("Caducidad")).toHaveValue("90");
  await button(page, "Cambiar token").click();
  await page.getByRole("dialog").getByRole("button", { name: "Cambiar token" }).click();
  const newToken = await readToken(page);
  expect(newToken).not.toBe(token);
  expect((await callTool(origin, token, "list_accounts")).status).toBe(401);
  expect((await callTool(origin, newToken, "list_accounts")).status).toBe(200);
  await button(page, "Copiar token").click();
  await button(page, "Listo").click();
  expect(await readBrowserStorage(page)).not.toContain(newToken);

  // Desconectado, su token ya no entra.
  await button(page, "Desconectar").click();
  await page.getByRole("dialog").getByRole("button", { name: "Desconectar" }).click();
  await expect(page.getByRole("heading", { name: "Asistentes" })).toBeVisible();
  await expect(permission).toHaveCount(0);
  expect((await callTool(origin, newToken, "list_accounts")).status).toBe(401);

  // Eliminado, sale de la lista y lo que hizo conserva su nombre.
  await page.getByRole("link", { name: NAME }).click();
  await button(page, "Eliminar").click();
  await page.getByRole("dialog").getByRole("button", { name: "Eliminar" }).click();
  await expect(page.getByRole("heading", { name: "Asistentes" })).toBeVisible();
  await expect(page.getByRole("link", { name: NAME })).toHaveCount(0);
  await page.getByRole("link", { name: "Lo que han hecho" }).click();
  await expect(change).toContainText(`${NAME} registró`);
});
