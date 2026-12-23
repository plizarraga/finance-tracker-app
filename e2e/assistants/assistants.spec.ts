import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { readBrowserStorage } from "../support/browser-storage.ts";
import { callTool } from "../support/mcp.ts";

const NAME = "Asistente de prueba";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Desde Preferencias, conecta un asistente. Da el token que se ve en pantalla. */
async function connect(page: Page): Promise<string> {
  await page.goto("/cuentas/ajustes");
  await page.getByRole("link", { name: "Asistentes" }).click();
  await page.getByRole("link", { name: "Conectar otro" }).click();
  await page.getByLabel("Nombre").fill(NAME);
  await button(page, "Conectar").click();
  return (await page.getByText(/^ftmcp_/).textContent()) ?? "";
}

test("conecta un asistente, lo deja registrar, deshace lo que hizo y lo desconecta", async ({
  page,
  context,
}) => {
  test.setTimeout(60_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const logs: string[] = [];
  page.on("console", (message) => logs.push(message.text()));

  // El token se ve una vez y no se queda en el navegador.
  const token = await connect(page);
  const { origin } = new URL(page.url());
  await expect(page.getByText(`${origin}/mcp`)).toBeVisible();
  await button(page, "Copiar valor de Authorization").click();
  await expect(button(page, "Copiado: valor de Authorization")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`Bearer ${token}`);
  expect(page.url()).not.toContain(token);
  await button(page, "Listo").click();
  const permission = page.getByRole("switch", { name: `${NAME} puede registrar` });
  await expect(permission).not.toBeChecked();
  expect(await readBrowserStorage(page)).not.toContain(token);
  expect(logs.join("\n")).not.toContain(token);

  // Empieza solo consultando.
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
  await button(page, "Dejar que registre").click();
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

  // Desconectado, su token ya no entra.
  await page.goto("/cuentas/ajustes/asistentes");
  await page.getByRole("link", { name: NAME }).click();
  await button(page, "Desconectar").click();
  await page.getByRole("dialog").getByRole("button", { name: "Desconectar" }).click();
  await expect(page.getByRole("heading", { name: "Asistentes" })).toBeVisible();
  await expect(permission).toHaveCount(0);
  expect((await callTool(origin, token, "list_accounts")).status).toBe(401);
});
