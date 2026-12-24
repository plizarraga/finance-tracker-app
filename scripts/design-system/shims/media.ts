import { useSyncExternalStore } from "react";
import { useScene } from "../scene.tsx";
/** El mismo de la app; una escena con `device` decide por el ancho de la ventana. */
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
export function useIsDesktop(): boolean {
  const { device } = useScene();
  const isWide = useMediaQuery("(min-width: 64rem)");
  return device ? device === "desktop" : isWide;
}
