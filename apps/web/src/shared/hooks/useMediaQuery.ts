import { useSyncExternalStore } from "react";

/** Si se cumple una condición de CSS, cuando no basta con una clase porque cambia lo que se pinta. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia?.(query);
      media?.addEventListener("change", notify);
      return () => media?.removeEventListener("change", notify);
    },
    () => window.matchMedia?.(query).matches ?? false,
  );
}

/** El ancho de `lg:` en Tailwind. Desde aquí hay barra arriba, mes y tabla; antes, todo es como en el teléfono. */
const DESKTOP = "(min-width: 64rem)";

export const useIsDesktop = (): boolean => useMediaQuery(DESKTOP);
