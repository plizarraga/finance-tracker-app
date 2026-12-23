import { type RefObject, useEffect, useEffectEvent } from "react";

/** Antes de esto todavía no se sabe si es un toque, un recorrido o un cierre. */
const DECIDE_PX = 8;
/** Cuánto hay que bajarla para cerrarla. */
const CLOSE_PX = 96;
/** Un tirón corto y rápido también la cierra: píxeles por milisegundo. */
const FLICK_SPEED = 0.6;
const FLICK_PX = 32;

const FIELDS = "input:not([type=checkbox]), select, textarea";

/**
 * Cierra `panel` al deslizarlo hacia abajo, siguiendo el dedo. Sobre el contenido solo cuando ya está hasta
 * arriba y no se está escribiendo: si no, el gesto es para recorrerlo.
 */
export function useSwipeDown(
  panel: RefObject<HTMLElement | null>,
  content: RefObject<HTMLElement | null>,
  onClose: () => void,
) {
  const close = useEffectEvent(onClose);

  useEffect(() => {
    const element = panel.current;
    if (!element) return;
    let start: { x: number; y: number; at: number } | undefined;
    let isDragging = false;
    let distance = 0;

    function settle() {
      if (!element) return;
      element.style.transition = "";
      element.style.transform = "";
    }

    function begin(event: TouchEvent) {
      // Llegó otro dedo a medio bajar: el gesto ya no cuenta.
      if (isDragging) settle();
      const [touch] = event.touches;
      const target = event.target as Element;
      const isOnContent = content.current?.contains(target) ?? false;
      const isForContent =
        isOnContent &&
        ((content.current?.scrollTop ?? 0) > 0 || document.activeElement?.matches(FIELDS));
      const ignores = event.touches.length !== 1 || target.closest(FIELDS) || isForContent;
      start =
        ignores || !touch ? undefined : { x: touch.clientX, y: touch.clientY, at: event.timeStamp };
      isDragging = false;
      distance = 0;
    }

    function move(event: TouchEvent) {
      const [touch] = event.touches;
      if (!start || !touch || !element) return;
      const down = touch.clientY - start.y;
      const side = Math.abs(touch.clientX - start.x);
      if (!isDragging) {
        if (Math.max(Math.abs(down), side) < DECIDE_PX) return;
        if (down <= side) return void (start = undefined);
        isDragging = true;
      }
      // Ni recorre lo de atrás ni cuenta como toque al soltar.
      if (event.cancelable) event.preventDefault();
      distance = Math.max(0, down);
      element.style.transition = "none";
      element.style.transform = `translateY(${distance}px)`;
    }

    function end(event: TouchEvent) {
      if (!start || !isDragging) return;
      const speed = distance / Math.max(1, event.timeStamp - start.at);
      start = undefined;
      const isFlick = distance > FLICK_PX && speed > FLICK_SPEED;
      if (event.type === "touchend" && (distance > CLOSE_PX || isFlick)) return close();
      settle();
    }

    element.addEventListener("touchstart", begin, { passive: true });
    // React lo registra como pasivo, y así no se puede evitar que el navegador recorra.
    element.addEventListener("touchmove", move, { passive: false });
    element.addEventListener("touchend", end);
    element.addEventListener("touchcancel", end);
    return () => {
      element.removeEventListener("touchstart", begin);
      element.removeEventListener("touchmove", move);
      element.removeEventListener("touchend", end);
      element.removeEventListener("touchcancel", end);
    };
  }, [panel, content]);
}
