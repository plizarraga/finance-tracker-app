import type { Page } from "@playwright/test";

/**
 * Espera la letra y las animaciones que terminan: antes, las medidas todavía no son las buenas. No espera los datos:
 * eso lo hace la prueba, con lo que debe verse.
 */
export const settle = (page: Page) =>
  page.evaluate(async () => {
    // Con la fuente de respaldo un texto mide otra cosa y puede ocupar otro renglón.
    await document.fonts.ready;
    const running = document
      .getAnimations()
      .filter((animation) => animation.effect?.getTiming().iterations !== Infinity);
    await Promise.allSettled(running.map((animation) => animation.finished));
  });
