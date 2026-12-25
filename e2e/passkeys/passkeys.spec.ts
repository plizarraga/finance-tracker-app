import { expect, type Page, test } from "@playwright/test";
import { withOwnUser } from "../support/own-user.ts";

withOwnUser();

/** Un dispositivo que guarda passkeys y contesta solo, como si la persona pusiera su huella. */
async function addAuthenticator(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send("WebAuthn.enable");
  await session.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

test("se crea una passkey, se cierra la sesión y se entra con ella", async ({ page }) => {
  await addAuthenticator(page);
  await page.goto("/cuentas/ajustes");
  await page.getByRole("link", { name: "Passkeys" }).click();
  await expect(page.getByText("Aún no hay passkeys")).toBeVisible();
  await page.getByRole("button", { name: "Nueva passkey" }).click();
  await expect(page.getByRole("listitem")).toContainText("Hoy");

  await page.getByRole("link", { name: "Tú" }).click();
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cerrar sesión" }).click();
  const answer = page.waitForResponse("**/api/v1/auth/passkey");
  await page.getByRole("button", { name: "Entrar con passkey" }).click();

  // La cookie es lo único que trae la sesión.
  expect((await answer).status()).toBe(204);
  await expect(page.getByRole("heading", { level: 1, name: "¿Qué registras?" })).toBeVisible();
  await page.getByRole("link", { name: "Tú" }).click();
  await expect(page.getByRole("link", { name: "Passkeys 1 creada" })).toBeVisible();
});
