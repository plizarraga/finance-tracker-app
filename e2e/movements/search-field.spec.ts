import { expect, test } from "@playwright/test";
import { settle } from "../support/settle.ts";

test("al tocar el buscador de Movimientos, el título y el campo no se mueven ni cambian de texto", async ({
  page,
}) => {
  const name = "Buscar por nombre, categoría o cuenta";
  const heading = page.getByRole("heading", { level: 1, name: "Movimientos" });
  await page.goto("/movimientos");
  const entry = page.getByRole("link", { name });
  await expect(page.getByRole("listitem").first()).toBeVisible();
  await settle(page);
  const title = await heading.boundingBox();
  const box = await entry.boundingBox();
  const text = await entry.innerText();

  await entry.click();

  const field = page.getByRole("searchbox", { name });
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute("placeholder", text);
  await settle(page);
  expect(await heading.boundingBox()).toEqual(title);
  expect(await page.getByRole("search").boundingBox()).toEqual(box);

  await page.getByRole("button", { name: "Cerrar" }).click();
  await expect(entry).toBeVisible();
});
