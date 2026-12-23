import type { Page } from "@playwright/test";

/**
 * Lo que no se puede tocar bien: mide menos de 48×48, se encima con otro o algo lo tapa aun después de
 * desplazarse hasta él. Con una hoja abierta revisa solo la hoja.
 */
export async function findTargetProblems(page: Page): Promise<string[]> {
  // A media animación las medidas todavía no son las buenas.
  await page.evaluate(async () => {
    const running = document
      .getAnimations()
      .filter((animation) => animation.effect?.getTiming().iterations !== Infinity);
    await Promise.allSettled(running.map((animation) => animation.finished));
  });
  return page.evaluate(() => {
    const MIN = 48;
    const root = document.querySelector("dialog[open]") ?? document.body;
    // El fondo de una hoja se toca para cerrarla y va debajo de ella a propósito.
    const isBackdrop = (el: Element) => Boolean(el.matches("dialog > button"));
    const targets = [
      ...root.querySelectorAll<HTMLElement>("a, button, input, select, textarea"),
    ].filter((el) => el.checkVisibility() && !isBackdrop(el));
    const nameOf = (el: HTMLElement) =>
      (el.ariaLabel || el.textContent?.trim() || el.getAttribute("name") || el.tagName).slice(
        0,
        40,
      );
    /** Lo fijo y lo que se pega a la orilla. */
    const isFixed = (el: Element | null): boolean =>
      el !== null &&
      (["fixed", "sticky"].includes(getComputedStyle(el).position) || isFixed(el.parentElement));
    const problems: string[] = [];
    /** La parte que se ve de algo en una lista que se desplaza: lo que queda fuera no se encima con nada. */
    const visibleY = (el: Element, top: number, bottom: number) => {
      const list = el.closest(".overflow-y-auto")?.getBoundingClientRect();
      return list
        ? { top: Math.max(top, list.top), bottom: Math.min(bottom, list.bottom) }
        : { top, bottom };
    };

    const boxes = targets.map((el) => {
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return { el, left, top, right, bottom, layer: isFixed(el) };
    });
    boxes.forEach((a, i) => {
      const width = a.right - a.left;
      const height = a.bottom - a.top;
      // Las medidas llegan con decimales: medio pixel no es una falta.
      if (width < MIN - 0.5 || height < MIN - 0.5) {
        problems.push(`«${nameOf(a.el)}» mide ${width.toFixed(0)}×${height.toFixed(0)}`);
      }
      if (a.left < -0.5 || a.right > innerWidth + 0.5) {
        problems.push(`«${nameOf(a.el)}» se sale de la pantalla`);
      }
      for (const b of boxes.slice(i + 1)) {
        // Lo fijo sí pasa por encima de lo que se desplaza; que no lo tape se ve abajo.
        if (a.layer !== b.layer) continue;
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const [ya, yb] = [visibleY(a.el, a.top, a.bottom), visibleY(b.el, b.top, b.bottom)];
        const y = Math.min(ya.bottom, yb.bottom) - Math.max(ya.top, yb.top);
        if (x > 1 && y > 1) problems.push(`«${nameOf(a.el)}» se encima con «${nameOf(b.el)}»`);
      }
    });

    const from = scrollY;
    for (const el of targets) {
      el.scrollIntoView({ block: "center", behavior: "instant" });
      const { left, top, right, bottom } = el.getBoundingClientRect();
      const [x, y] = [(left + right) / 2, (top + bottom) / 2];
      const points = [
        [x, y],
        [left + 3, y],
        [right - 3, y],
        [x, top + 3],
        [x, bottom - 3],
      ] as const;
      for (const [px, py] of points) {
        const hit = document.elementFromPoint(px, py);
        if (hit && (el.contains(hit) || hit.closest("label")?.control === el)) continue;
        const by = hit instanceof HTMLElement ? nameOf(hit) : "nada";
        problems.push(
          `«${nameOf(el)}» queda tapado por «${by}» en ${px.toFixed(0)},${py.toFixed(0)}`,
        );
        break;
      }
    }
    scrollTo({ top: from, behavior: "instant" });
    if (document.documentElement.scrollWidth > innerWidth)
      problems.push("La página se desplaza de lado");
    return problems;
  });
}
