import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "@playwright/test";
import {
  AMOUNTS,
  DESKTOP_SCREENS,
  openScreen,
  type Screen,
  SCREENS,
  SIGNED_OUT_SCREENS,
} from "../support/screens.ts";
import { settle } from "../support/settle.ts";
import { EXTRA_DESKTOP, EXTRA_PHONE, EXTRA_SIGNED_OUT } from "./extra-screens.ts";

Object.assign(AMOUNTS, { more: "6250.40", less: "5000", cash: "92000" });

/** Fuera de `test-results`, que Playwright vacía en cada corrida. */
const OUT = resolve(import.meta.dirname, "../.captures");
/** Una lista larga se corta: lo que sigue es más de lo mismo. */
const MAX_HEIGHT = 1800;

/** Estas guardan algo en la base: van al final, para que las demás salgan con los datos de siempre. */
const WRITES =
  /^(Confirmación$|Tarjeta comparada$|Compras en proceso|Pago de la tarjeta|Cuenta del pago|(Diferencia|Ajuste) en el cierre)/;
const writesLast = (screens: Screen[]) => [
  ...screens.filter(({ name }) => !WRITES.test(name)),
  ...screens.filter(({ name }) => WRITES.test(name)),
];

const slugOf = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function capture(screen: Screen, device: "telefono" | "computadora") {
  const { name } = screen;
  test(name, async ({ page }) => {
    const { width, height } = page.viewportSize() ?? { width: 390, height: 844 };
    await openScreen(page, screen);
    // Sin esto, lo último que se tocó sale con el color de cuando se le pasa el ratón.
    if (device === "computadora") await page.mouse.move(0, 0);
    await settle(page);
    const full = await page.evaluate(() =>
      document.querySelector("dialog[open]") ? 0 : document.documentElement.scrollHeight,
    );
    const tall = Math.min(Math.max(full, height), MAX_HEIGHT);
    if (tall !== height) {
      await page.setViewportSize({ width, height: tall });
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    }
    const slug = slugOf(name);
    mkdirSync(`${OUT}/${device}`, { recursive: true });
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await settle(page);
      await page.screenshot({ path: `${OUT}/${device}/${slug}-${theme}.png` });
    }
    const info = { slug, name, device, width, height: tall, url: new URL(page.url()).pathname };
    writeFileSync(`${OUT}/${device}/${slug}.json`, JSON.stringify(info));
  });
}

test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

test.describe("telefono", () => {
  test.use({ deviceScaleFactor: 2 });
  const replaced = new Set(EXTRA_PHONE.map(({ name }) => name));
  const phone = [...SCREENS.filter(({ name }) => !replaced.has(name)), ...EXTRA_PHONE];
  for (const screen of writesLast(phone)) capture(screen, "telefono");
  test.describe("sin sesión", () => {
    test.use({ storageState: { cookies: [], origins: [] } });
    for (const screen of [...SIGNED_OUT_SCREENS, ...EXTRA_SIGNED_OUT]) capture(screen, "telefono");
  });
});

test.describe("computadora", () => {
  test.use({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1.5,
    isMobile: false,
    hasTouch: false,
  });
  for (const screen of writesLast([...DESKTOP_SCREENS, ...EXTRA_DESKTOP])) {
    capture(screen, "computadora");
  }
  test.describe("sin sesión", () => {
    test.use({ storageState: { cookies: [], origins: [] } });
    for (const screen of [...SIGNED_OUT_SCREENS, ...EXTRA_SIGNED_OUT])
      capture(screen, "computadora");
  });
});
