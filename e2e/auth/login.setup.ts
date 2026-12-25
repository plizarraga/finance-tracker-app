import { expect, test } from "@playwright/test";
import { openPassword } from "../support/screens.ts";
import { findTargetProblems } from "../support/tap-targets.ts";
import { SESSION_FILE, USER } from "../support/user.ts";

test("inicia sesión y abre en Registrar", async ({ page }) => {
  const scripts: string[] = [];
  page.on("response", async (response) => {
    if (response.request().resourceType() === "script") scripts.push(await response.text());
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Finanzas" })).toBeVisible();
  expect(await findTargetProblems(page)).toEqual([]);
  await openPassword(page);
  expect(await findTargetProblems(page)).toEqual([]);
  await page.getByLabel("Correo").fill(USER.email);
  await page.getByLabel("Contraseña").fill(USER.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Celular/ })).toBeVisible();

  // Zod pesa 26 kB comprimido y la web no lo necesita: ver «Decisiones» en CLAUDE.md.
  expect(scripts.length).toBeGreaterThan(2);
  expect(scripts.filter((code) => code.includes("ZodError"))).toEqual([]);
  await page.context().storageState({ path: SESSION_FILE });
});
